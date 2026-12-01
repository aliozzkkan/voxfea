// Doğrulama: konsol kiriş FEM sonucu ile Timoshenko analitik çözümünü karşılaştırır.
// Çalıştırma: node test/beam.test.mjs
import {
  hexStiffness, hexElement, makeCantilever, cantileverBC, cantileverAnalytic, solve, elementStresses,
} from '../src/solver.js';

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'GEÇTİ ' : 'KALDI '} ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
};

// 1) Eleman matrisi simetrik olmalı ve rijit cisim hareketinde kuvvet üretmemeli
for (const incompatible of [false, true]) {
  const KE = hexStiffness(0.3, { incompatible });
  let asym = 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++)
    asym = Math.max(asym, Math.abs(KE[i * 24 + j] - KE[j * 24 + i]));
  // x yönünde öteleme
  let rigid = 0;
  for (let i = 0; i < 24; i++) {
    let s = 0;
    for (let a = 0; a < 8; a++) s += KE[i * 24 + a * 3];
    rigid = Math.max(rigid, Math.abs(s));
  }
  const tag = incompatible ? 'eğilme modlu' : 'standart';
  check(`KE simetrik (${tag})`, asym < 1e-12, `max fark=${asym.toExponential(1)}`);
  check(`KE rijit öteleme (${tag})`, rigid < 1e-12, `max kuvvet=${rigid.toExponential(1)}`);
}

// 2) Konsol kiriş: 100 x 10 x 10 mm çelik, uçta 100 N
const P = { L: 100, b: 10, t: 10, E: 210000, nu: 0.3, F: 100 };
const an = cantileverAnalytic(P);
console.log(`\nAnalitik (Timoshenko) uç sehim: ${an.deflection.toFixed(4)} mm, kök gerilmesi: ${an.rootStress.toFixed(1)} MPa\n`);
console.log('eleman      kalınlıkta  eleman sayısı  iterasyon  süre     sehim (mm)  hata     orta açıklık σxx  hata');

for (const incompatible of [false, true]) {
  const { KE, R } = hexElement(P.nu, { incompatible });
  for (const nThick of [2, 4, 8]) {
    const grid = makeCantilever({ ...P, nThick });
    const { fixed, forces } = cantileverBC(grid, P.F);
    const t0 = performance.now();
    const { u, iterations } = solve(grid, { E: P.E, nu: P.nu, fixed, forces, KE });
    const ms = performance.now() - t0;

    // Uç yüzündeki düğümlerin ortalama düşey yer değiştirmesi
    let sum = 0, cnt = 0;
    for (let k = 0; k <= grid.nz; k++)
      for (let j = 0; j <= grid.ny; j++) { sum += u[grid.node(grid.nx, j, k) * 3 + 2]; cnt++; }
    const tip = -sum / cnt;
    const errD = (tip - an.deflection) / an.deflection;

    // Orta açıklıkta en üst sıradaki elemanın merkez gerilmesi
    const { stress, vonMises } = elementStresses(grid, u, P.E, P.nu, R);
    const ei = Math.floor(grid.nx / 2), ek = grid.nz - 1, ej = Math.floor(grid.ny / 2);
    const e = grid.elems.findIndex(([i, j, k]) => i === ei && j === ej && k === ek);
    const x = (ei + 0.5) * grid.h, z = (ek + 0.5) * grid.h - P.t / 2;
    const sxxAn = an.stressAt(x, z);
    const sxx = stress[e * 6];
    const errS = (sxx - sxxAn) / sxxAn;

    const tag = incompatible ? 'eğilme modlu' : 'standart    ';
    console.log(
      `${tag}  ${String(nThick).padStart(5)}       ${String(grid.elems.length).padStart(8)}     ${String(iterations).padStart(6)}  ${ms.toFixed(0).padStart(5)} ms  ${tip.toFixed(4).padStart(8)}   ${(errD * 100).toFixed(1).padStart(5)}%   ${sxx.toFixed(2).padStart(7)} / ${sxxAn.toFixed(2)}  ${(errS * 100).toFixed(1).padStart(5)}%`,
    );
    // Yüzey gerilmesi: aynı elemanın köşelerindeki en büyük değer, el hesabındaki üst lif değeriyle
    const surfAn = an.stressAt(ei * grid.h, P.t / 2);
    const errV = (vonMises[e] - surfAn) / surfAn;
    let vmMax = 0; for (const v of vonMises) vmMax = Math.max(vmMax, v);
    console.log(`              yüzey von Mises (orta açıklık): ${vonMises[e].toFixed(2)} / ${surfAn.toFixed(2)} (${(errV * 100).toFixed(1)}%)   en büyük: ${vmMax.toFixed(1)} / kök ${an.rootStress.toFixed(1)}`);
    if (incompatible && nThick >= 4) check(`  yüzey gerilmesi hatası < %3 (n=${nThick})`, Math.abs(errV) < 0.03);
    if (incompatible && nThick >= 4) {
      check(`  sehim hatası < %2 (n=${nThick})`, Math.abs(errD) < 0.02);
      check(`  gerilme hatası < %2 (n=${nThick})`, Math.abs(errS) < 0.02);
    }
  }
}

console.log(failed ? `\n${failed} kontrol KALDI` : '\nTüm kontroller GEÇTİ');
process.exit(failed ? 1 : 0);
