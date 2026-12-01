// Hız ölçümü: tüm şablonları "orta" çözünürlükte varsayılan yüklerle çözer.
// Çalıştırma: node test/bench.mjs [jacobi|mg]
import { TEMPLATES, templateDefaults, chooseTemplateGrid, keepLargestComponent, surfaceFaces, selectBySpec } from '../src/geometry.js';
import { assemble } from '../src/bc.js';
import { VoxelGrid, hexElement, solve, solveMG, elementStresses } from '../src/solver.js';

const which = process.argv[2] ?? 'both';
const E = 210000, nu = 0.3, tol = 1e-7;
const { KE, R } = hexElement(nu);

for (const [key, tpl] of Object.entries(TEMPLATES)) {
  const p = templateDefaults(key);
  const v = chooseTemplateGrid(tpl, p, process.env.RES ?? 'orta');
  keepLargestComponent(v);
  const grid = new VoxelGrid(v.nx, v.ny, v.nz, v.h, v.solid);
  const surf = surfaceFaces(grid);
  const groups = tpl.defaults.map((d) => ({ ...d, keys: new Set(selectBySpec(surf, d.select).map((i) => surf.faces[i].key)) }));
  const { fixed, forces } = assemble(grid, surf, groups);
  const row = [`${tpl.name.padEnd(24)} ${String(grid.elems.length).padStart(6)} voksel`];
  const res = {};
  for (const [name, fn] of [['jacobi', solve], ['mg', solveMG]]) {
    if (which !== 'both' && which !== name) continue;
    if (!fn) continue;
    const t0 = performance.now();
    const r = fn(grid, { E, nu, fixed, forces, KE, tol, maxIter: 20000, mg: JSON.parse(process.env.MG ?? '{}') });
    const ms = performance.now() - t0;
    const { vonMises } = elementStresses(grid, r.u, E, nu, R);
    let umax = 0;
    for (let i = 0; i < r.u.length; i++) umax = Math.max(umax, Math.abs(r.u[i]));
    res[name] = { umax, vm: Math.max(...vonMises) };
    row.push(`${name}: ${String(r.iterations).padStart(5)} it ${(ms / 1000).toFixed(2).padStart(6)} sn`);
  }
  if (res.jacobi && res.mg)
    row.push(`fark: u ${(((res.mg.umax - res.jacobi.umax) / res.jacobi.umax) * 100).toExponential(1)}%, σ ${(((res.mg.vm - res.jacobi.vm) / res.jacobi.vm) * 100).toExponential(1)}%`);
  console.log(row.join('  |  '));
}
