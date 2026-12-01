// Geometri → sınır koşulu → çözüm zincirinin testi.
// Çalıştırma: node test/pipeline.test.mjs
import {
  TEMPLATES, voxelizeTemplate, voxelizeTriangles, keepLargestComponent, surfaceFaces,
  floodPlane, brushSelect, selectBySpec, parseSTL,
} from '../src/geometry.js';
import { assemble, G } from '../src/bc.js';
import { VoxelGrid, hexElement, solve, solveMG, elementStresses, cantileverAnalytic } from '../src/solver.js';

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${name}  ${detail}`);
  if (!ok) failed++;
};

// --- 1) STL: 10 mm küp (binary), 1 mm vokselle tam 1000 voksel olmalı
function cubeSTL(a) {
  const v = [[0, 0, 0], [a, 0, 0], [a, a, 0], [0, a, 0], [0, 0, a], [a, 0, a], [a, a, a], [0, a, a]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]];
  const tris = quads.flatMap(([p, q, r, s]) => [[p, q, r], [p, r, s]]);
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const dv = new DataView(buf);
  dv.setUint32(80, tris.length, true);
  tris.forEach((t, i) => t.forEach((vi, c) => v[vi].forEach((x, d) => dv.setFloat32(84 + i * 50 + 12 + c * 12 + d * 4, x, true))));
  return buf;
}
{
  const tris = parseSTL(cubeSTL(10));
  check('Binary STL okunuyor', tris.length === 12 * 9, `${tris.length / 9} üçgen`);
  const v = voxelizeTriangles(tris, 1);
  const n = v.solid.reduce((a, b) => a + b, 0);
  check('Küp vokselleştirme', n === 1000, `${n} voksel (beklenen 1000)`);
  const ascii = `solid k\n facet normal 0 0 1\n outer loop\n vertex 0 0 0\n vertex 1 0 0\n vertex 0 1 0\n endloop\n endfacet\nendsolid`;
  check('ASCII STL okunuyor', parseSTL(new TextEncoder().encode(ascii).buffer).length === 9);
}

// --- 2) Kopuk parçacık temizliği
{
  const nx = 5, ny = 1, nz = 1;
  const v = { nx, ny, nz, solid: Uint8Array.from([1, 1, 1, 0, 1]) };
  const removed = keepLargestComponent(v);
  check('Kopuk parçacık siliniyor', removed === 1 && v.solid[4] === 0);
}

// --- 3) Şablon kiriş, genel zincirle çözülünce analitik sonucu vermeli
{
  const P = { L: 100, b: 10, t: 10 };
  const tpl = TEMPLATES.beam;
  const v = voxelizeTemplate(tpl, P, 2.5);
  const grid = new VoxelGrid(v.nx, v.ny, v.nz, v.h, v.solid);
  const surf = surfaceFaces(grid);
  check('Yüzey sayısı', surf.faces.length === 2 * (40 * 4 + 40 * 4 + 4 * 4), `${surf.faces.length}`);

  const top = selectBySpec(surf, { dir: 5, at: 'max' });
  const flood = floodPlane(grid, surf, top[0]);
  check('Düzlem seçimi üst yüzün tamamını alıyor', flood.length === 40 * 4, `${flood.length}`);
  const brush = brushSelect(surf, top[20], 3);
  check('Fırça yalnızca yakın ve aynı yöne bakan yüzleri alıyor', brush.length > 0 && brush.every((i) => surf.faces[i].d === 5 || surf.faces[i].d !== 4));

  const F = 100;
  const groups = tpl.defaults.map((d) => ({
    type: d.type, kg: d.type === 'load' ? F / G : 0, direction: d.direction,
    keys: new Set(selectBySpec(surf, d.select).map((i) => surf.faces[i].key)),
  }));
  const { fixed, forces, totalN } = assemble(grid, surf, groups);
  check('Toplam yük doğru', Math.abs(totalN - F) < 1e-9);
  let fz = 0;
  for (let n = 0; n < grid.nNodes; n++) fz += forces[n * 3 + 2];
  check('Düğüm kuvvetlerinin toplamı yüke eşit', Math.abs(fz + F) < 1e-9, `${fz.toFixed(6)} N`);

  const E = 210000, nu = 0.3;
  const { KE, R } = hexElement(nu);
  const { u, residual } = solve(grid, { E, nu, fixed, forces, KE, tol: 1e-7 });
  let tip = 0, cnt = 0;
  for (let k = 0; k <= grid.nz; k++) for (let j = 0; j <= grid.ny; j++) { tip += u[grid.node(grid.nx, j, k) * 3 + 2]; cnt++; }
  tip = -tip / cnt;
  const an = cantileverAnalytic({ ...P, E, nu, F });
  const err = (tip - an.deflection) / an.deflection;
  check('Şablon kiriş sehimi analitikle uyumlu', Math.abs(err) < 0.02, `${tip.toFixed(4)} / ${an.deflection.toFixed(4)} mm (${(err * 100).toFixed(1)}%), kalıntı ${residual.toExponential(1)}`);
  const { vonMises } = elementStresses(grid, u, E, nu, R);
  check('Gerilmeler sonlu', vonMises.every(Number.isFinite));

  // Çok seviyeli çözücü aynı sonucu daha az iterasyonla vermeli
  const mg = solveMG(grid, { E, nu, fixed, forces, KE, tol: 1e-7 });
  let du = 0, um = 0;
  for (let i = 0; i < u.length; i++) { du = Math.max(du, Math.abs(mg.u[i] - u[i])); um = Math.max(um, Math.abs(u[i])); }
  check('Multigrid sonucu Jacobi ile aynı', du / um < 1e-5, `bağıl fark ${(du / um).toExponential(1)}, ${mg.iterations} iterasyon, ${mg.levels} seviye`);
  const { iterations: itJ } = solve(grid, { E, nu, fixed, forces, KE, tol: 1e-7 });
  check('Multigrid daha az iterasyon kullanıyor', mg.iterations < itJ / 5, `${mg.iterations} / ${itJ}`);

  // Kendi ağırlığı: toplam ağırlık = hacim × yoğunluk × g
  const { weightN } = assemble(grid, surf, groups, { gravity: true, density: 7.85 });
  const expected = 100 * 10 * 10 * 7.85e-6 * G;
  check('Kendi ağırlığı doğru', Math.abs(weightN - expected) < 1e-9, `${weightN.toFixed(4)} N`);
}

// --- 4) Tüm şablonlar voksellenebiliyor ve varsayılan seçimleri boş değil
for (const [key, tpl] of Object.entries(TEMPLATES)) {
  const p = Object.fromEntries(tpl.params.map((q) => [q.key, q.value]));
  const v = voxelizeTemplate(tpl, p, tpl.thin(p) / 2);
  const grid = new VoxelGrid(v.nx, v.ny, v.nz, v.h, v.solid);
  const surf = surfaceFaces(grid);
  const ok = tpl.validate(p) === null && tpl.defaults.every((d) => selectBySpec(surf, d.select).length > 0);
  check(`Şablon "${tpl.name}"`, ok, `${grid.elems.length} voksel`);
}

console.log(failed ? `\n${failed} kontrol KALDI` : '\nTüm kontroller GEÇTİ');
process.exit(failed ? 1 : 0);
