// Voksel tabanlı doğrusal statik FEM çözücüsü.
// Birimler: mm, N, MPa. Her voksel h kenarlı bir küp = 8 düğümlü hexa eleman.
// Tüm elemanlar aynı olduğu için eleman rijitlik matrisi yalnızca bir kez hesaplanır.

const NODE_SIGNS = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];

/** İzotropik malzeme matrisi D (6x6, düz dizi). Gerinim sırası: xx yy zz xy yz zx */
export function isotropicD(E, nu) {
  const lam = (E * nu) / ((1 + nu) * (1 - 2 * nu));
  const mu = E / (2 * (1 + nu));
  const D = new Float64Array(36);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) D[i * 6 + j] = lam;
    D[i * 6 + i] = lam + 2 * mu;
    D[(i + 3) * 6 + (i + 3)] = mu;
  }
  return D;
}

/** Bir "şekil fonksiyonu türevi" d = [dx,dy,dz] ve yer değiştirme bileşeni c için B sütunu */
function bColumn(d, c, out) {
  const [dx, dy, dz] = d;
  out[0] = c === 0 ? dx : 0;
  out[1] = c === 1 ? dy : 0;
  out[2] = c === 2 ? dz : 0;
  out[3] = c === 0 ? dy : c === 1 ? dx : 0;
  out[4] = c === 1 ? dz : c === 2 ? dy : 0;
  out[5] = c === 0 ? dz : c === 2 ? dx : 0;
  return out;
}

/** Birim küpte (h=1) şekil fonksiyonlarının x,y,z türevleri */
function nodeDerivs(xi, eta, zeta) {
  const out = [];
  for (const [sx, sy, sz] of NODE_SIGNS) {
    // dN/dξ * dξ/dx, h=1 için dξ/dx = 2
    out.push([
      2 * (sx / 8) * (1 + sy * eta) * (1 + sz * zeta),
      2 * (sy / 8) * (1 + sx * xi) * (1 + sz * zeta),
      2 * (sz / 8) * (1 + sx * xi) * (1 + sy * eta),
    ]);
  }
  return out;
}

/** Eğilme modları (incompatible modes): P = 1 - ξ², yalnızca kendi ekseninde türevi var */
function bubbleDerivs(xi, eta, zeta) {
  return [
    [2 * -2 * xi, 0, 0],
    [0, 2 * -2 * eta, 0],
    [0, 0, 2 * -2 * zeta],
  ];
}

function buildB(derivs) {
  const n = derivs.length * 3;
  const B = Array.from({ length: 6 }, () => new Float64Array(n));
  const col = new Float64Array(6);
  derivs.forEach((d, a) => {
    for (let c = 0; c < 3; c++) {
      bColumn(d, c, col);
      for (let r = 0; r < 6; r++) B[r][a * 3 + c] = col[r];
    }
  });
  return B;
}

// K += w * Bi^T D Bj
function addBtDB(K, Bi, Bj, D, w) {
  const ni = Bi[0].length, nj = Bj[0].length;
  const DBj = Array.from({ length: 6 }, () => new Float64Array(nj));
  for (let r = 0; r < 6; r++)
    for (let s = 0; s < 6; s++) {
      const d = D[r * 6 + s];
      if (d === 0) continue;
      for (let j = 0; j < nj; j++) DBj[r][j] += d * Bj[s][j];
    }
  for (let i = 0; i < ni; i++)
    for (let r = 0; r < 6; r++) {
      const b = Bi[r][i];
      if (b === 0) continue;
      for (let j = 0; j < nj; j++) K[i][j] += w * b * DBj[r][j];
    }
}

function solveDense(A, B) {
  // A x = B (A: n×n, B: n×m), Gauss eliminasyonu. Küçük matrisler için.
  const n = A.length, m = B[0].length;
  const a = A.map((r) => Float64Array.from(r));
  const b = B.map((r) => Float64Array.from(r));
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(a[i][k]) > Math.abs(a[p][k])) p = i;
    [a[k], a[p]] = [a[p], a[k]];
    [b[k], b[p]] = [b[p], b[k]];
    for (let i = k + 1; i < n; i++) {
      const f = a[i][k] / a[k][k];
      for (let j = k; j < n; j++) a[i][j] -= f * a[k][j];
      for (let j = 0; j < m; j++) b[i][j] -= f * b[k][j];
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    for (let j = 0; j < m; j++) {
      let s = b[k][j];
      for (let i = k + 1; i < n; i++) s -= a[k][i] * b[i][j];
      b[k][j] = s / a[k][k];
    }
  }
  return b;
}

/**
 * E=1, h=1 için 24x24 eleman rijitlik matrisi (düz dizi).
 * incompatible=true: Wilson/Taylor eğilme modları eklenir ve statik yoğunlaştırma ile
 * elenir. Böylece standart hexa elemanın eğilmedeki "kilitlenme" sorunu ortadan kalkar.
 * Matris tek sefer hesaplandığı için bu ek maliyet çözüm süresine yansımaz.
 */
export function hexStiffness(nu, opts) {
  return hexElement(nu, opts).KE;
}

/** KE ile birlikte R (9x24) döner: eğilme modu katsayıları alpha = R · u_e */
export function hexElement(nu, { incompatible = true } = {}) {
  const D = isotropicD(1, nu);
  const g = 1 / Math.sqrt(3);
  const w = 1 / 8; // detJ = (h/2)^3, ağırlıklar 1
  const zeros = (r, c) => Array.from({ length: r }, () => new Float64Array(c));
  const Kuu = zeros(24, 24), Kua = zeros(24, 9), Kaa = zeros(9, 9);
  for (const xi of [-g, g])
    for (const eta of [-g, g])
      for (const zeta of [-g, g]) {
        const Bu = buildB(nodeDerivs(xi, eta, zeta));
        addBtDB(Kuu, Bu, Bu, D, w);
        if (incompatible) {
          const Ba = buildB(bubbleDerivs(xi, eta, zeta));
          addBtDB(Kua, Bu, Ba, D, w);
          addBtDB(Kaa, Ba, Ba, D, w);
        }
      }
  let R = null;
  if (incompatible) {
    // K = Kuu - Kua Kaa^-1 Kau
    const Kau = Array.from({ length: 9 }, (_, i) => Float64Array.from({ length: 24 }, (_, j) => Kua[j][i]));
    const X = solveDense(Kaa, Kau); // 9×24
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 24; j++) {
        let s = 0;
        for (let k = 0; k < 9; k++) s += Kua[i][k] * X[k][j];
        Kuu[i][j] -= s;
      }
    // alpha = -Kaa^-1 Kau u  (E ve h'den bağımsız)
    R = new Float64Array(9 * 24);
    for (let k = 0; k < 9; k++) for (let j = 0; j < 24; j++) R[k * 24 + j] = -X[k][j];
  }
  const KE = new Float64Array(576);
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) KE[i * 24 + j] = Kuu[i][j];
  return { KE, R };
}

/** Voksel ızgarası: nx*ny*nz eleman, solid[e]=1 ise dolu */
export class VoxelGrid {
  constructor(nx, ny, nz, h, solid) {
    Object.assign(this, { nx, ny, nz, h, solid });
    this.nNodes = (nx + 1) * (ny + 1) * (nz + 1);
    this.nDofs = this.nNodes * 3;
    const elems = [];
    for (let k = 0; k < nz; k++)
      for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) if (solid[this.elem(i, j, k)]) elems.push([i, j, k]);
    this.elems = elems;
    this.dofs = new Int32Array(elems.length * 24);
    elems.forEach(([i, j, k], e) => {
      NODE_SIGNS.forEach(([sx, sy, sz], a) => {
        const n = this.node(i + (sx + 1) / 2, j + (sy + 1) / 2, k + (sz + 1) / 2);
        for (let c = 0; c < 3; c++) this.dofs[e * 24 + a * 3 + c] = n * 3 + c;
      });
    });
    // Herhangi bir dolu elemana bağlı olmayan düğümler (boşluktaki düğümler)
    this.active = new Uint8Array(this.nNodes);
    for (let d = 0; d < this.dofs.length; d += 3) this.active[this.dofs[d] / 3] = 1;
  }
  elem(i, j, k) { return i + this.nx * (j + this.ny * k); }
  node(i, j, k) { return i + (this.nx + 1) * (j + (this.ny + 1) * k); }
  nodePos(n) {
    const nx1 = this.nx + 1, ny1 = this.ny + 1;
    const i = n % nx1, j = Math.floor(n / nx1) % ny1, k = Math.floor(n / (nx1 * ny1));
    return [i * this.h, j * this.h, k * this.h];
  }
  isSolid(i, j, k) {
    if (i < 0 || j < 0 || k < 0 || i >= this.nx || j >= this.ny || k >= this.nz) return false;
    return this.solid[this.elem(i, j, k)] === 1;
  }
}

/**
 * Matris kurmadan (matrix-free) ön koşullu eşlenik gradyan çözümü.
 * fixed: Uint8Array(nDofs), 1 = sabit serbestlik derecesi (yer değiştirme 0)
 * forces: Float64Array(nDofs)
 */
export function solve(grid, { E, nu, fixed, forces, KE, tol = 1e-8, maxIter = 20000, onProgress }) {
  const n = grid.nDofs, { dofs } = grid;
  const nEl = grid.elems.length;
  const scale = E * grid.h;
  const ue = new Float64Array(24);

  const matvec = (x, y) => {
    y.fill(0);
    for (let e = 0; e < nEl; e++) {
      const o = e * 24;
      for (let a = 0; a < 24; a++) ue[a] = x[dofs[o + a]];
      for (let a = 0; a < 24; a++) {
        let s = 0;
        const row = a * 24;
        for (let b = 0; b < 24; b++) s += KE[row + b] * ue[b];
        y[dofs[o + a]] += scale * s;
      }
    }
    for (let i = 0; i < n; i++) if (fixed[i]) y[i] = 0;
  };

  // Jacobi ön koşullayıcı: köşegen elemanlar
  const diag = new Float64Array(n);
  for (let e = 0; e < nEl; e++)
    for (let a = 0; a < 24; a++) diag[dofs[e * 24 + a]] += scale * KE[a * 24 + a];
  const inv = new Float64Array(n);
  for (let i = 0; i < n; i++) inv[i] = fixed[i] || diag[i] === 0 ? 0 : 1 / diag[i];

  const u = new Float64Array(n);
  const r = Float64Array.from(forces);
  for (let i = 0; i < n; i++) if (fixed[i] || diag[i] === 0) r[i] = 0;
  const z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = inv[i] * r[i];
  p.set(z);
  let rz = dot(r, z);
  const r0 = Math.sqrt(dot(r, r)) || 1;
  let it = 0, rel = 1;
  for (; it < maxIter; it++) {
    rel = Math.sqrt(dot(r, r)) / r0;
    if (!(rel >= tol)) break; // yakınsadı ya da sayısal olarak bozuldu (NaN)
    matvec(p, q);
    const alpha = rz / dot(p, q);
    for (let i = 0; i < n; i++) { u[i] += alpha * p[i]; r[i] -= alpha * q[i]; }
    for (let i = 0; i < n; i++) z[i] = inv[i] * r[i];
    const rzNew = dot(r, z);
    const beta = rzNew / rz;
    rz = rzNew;
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
    if (onProgress && it % 50 === 0) onProgress(it, rel);
  }
  return { u, iterations: it, residual: rel };
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

const vonMisesOf = ([sx, sy, sz, txy, tyz, tzx]) =>
  Math.sqrt(0.5 * ((sx - sy) ** 2 + (sy - sz) ** 2 + (sz - sx) ** 2) + 3 * (txy ** 2 + tyz ** 2 + tzx ** 2));

/**
 * Eleman gerilmeleri.
 *  stress    : eleman merkezindeki gerilme bileşenleri (nEl*6)
 *  vonMises  : elemanın 8 köşesindeki en büyük von Mises değeri. En büyük gerilme genelde
 *              parçanın yüzeyinde oluştuğu için güvenlik katsayısı bu değerle hesaplanmalı;
 *              merkez değeri kullanılırsa kaba voksellerde gerilme olduğundan düşük çıkar.
 *  R         : hexElement'ten gelen eğilme modu kurtarma matrisi (eğilme modlu elemanda gerekli)
 */
export function elementStresses(grid, u, E, nu, R = null) {
  const D = isotropicD(E, nu);
  const Bc = buildB(nodeDerivs(0, 0, 0)); // merkezde eğilme modlarının katkısı sıfırdır
  const corners = NODE_SIGNS.map(([x, y, z]) => ({
    Bu: buildB(nodeDerivs(x, y, z)),
    Ba: buildB(bubbleDerivs(x, y, z)),
  }));
  const nEl = grid.elems.length;
  const stress = new Float64Array(nEl * 6), vonMises = new Float64Array(nEl);
  const ue = new Float64Array(24), alpha = new Float64Array(9);
  const eps = new Float64Array(6), sig = new Float64Array(6);

  const strainToStress = (out) => {
    for (let r = 0; r < 6; r++) {
      let v = 0;
      for (let c = 0; c < 6; c++) v += D[r * 6 + c] * eps[c];
      out[r] = v;
    }
  };

  for (let e = 0; e < nEl; e++) {
    for (let a = 0; a < 24; a++) ue[a] = u[grid.dofs[e * 24 + a]] / grid.h;
    alpha.fill(0);
    if (R) for (let k = 0; k < 9; k++) {
      let s = 0;
      for (let j = 0; j < 24; j++) s += R[k * 24 + j] * ue[j];
      alpha[k] = s;
    }

    eps.fill(0);
    for (let a = 0; a < 24; a++) for (let r = 0; r < 6; r++) eps[r] += Bc[r][a] * ue[a];
    strainToStress(stress.subarray(e * 6, e * 6 + 6));

    let vmMax = 0;
    for (const { Bu, Ba } of corners) {
      eps.fill(0);
      for (let a = 0; a < 24; a++) for (let r = 0; r < 6; r++) eps[r] += Bu[r][a] * ue[a];
      if (R) for (let k = 0; k < 9; k++) for (let r = 0; r < 6; r++) eps[r] += Ba[r][k] * alpha[k];
      strainToStress(sig);
      vmMax = Math.max(vmMax, vonMisesOf(sig));
    }
    vonMises[e] = vmMax;
  }
  return { stress, vonMises };
}

/**
 * Konsol kiriş: x=0 yüzü ankastre, x=L uç yüzüne toplam F kuvveti (-z yönünde).
 * x uzunluk, y genişlik (b), z yükseklik (t). nThick: kalınlık boyunca voksel sayısı.
 */
export function makeCantilever({ L, b, t, nThick }) {
  const h = t / nThick;
  const nx = Math.round(L / h), ny = Math.round(b / h), nz = nThick;
  const solid = new Uint8Array(nx * ny * nz).fill(1);
  const grid = new VoxelGrid(nx, ny, nz, h, solid);
  return grid;
}

export function cantileverBC(grid, F) {
  const { nx, ny, nz } = grid;
  const fixed = new Uint8Array(grid.nDofs);
  const forces = new Float64Array(grid.nDofs);
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++) {
      const n = grid.node(0, j, k);
      fixed[n * 3] = fixed[n * 3 + 1] = fixed[n * 3 + 2] = 1;
    }
  // Uç yüzündeki her eleman yüzüne F/nYüz, 4 düğümüne eşit paylaştırılır
  const perFace = F / (ny * nz) / 4;
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (const [dj, dk] of [[0, 0], [1, 0], [1, 1], [0, 1]])
        forces[grid.node(nx, j + dj, k + dk) * 3 + 2] -= perFace;
  return { fixed, forces };
}

/** Timoshenko kiriş teorisi ile analitik çözüm */
export function cantileverAnalytic({ L, b, t, E, nu, F }) {
  const I = (b * t ** 3) / 12, A = b * t, G = E / (2 * (1 + nu)), kappa = 5 / 6;
  const bending = (F * L ** 3) / (3 * E * I);
  const shear = (F * L) / (kappa * G * A);
  return {
    I,
    deflection: bending + shear,
    deflectionEB: bending,
    rootStress: (F * L * (t / 2)) / I,
    stressAt: (x, z) => (F * (L - x) * z) / I, // z: tarafsız eksenden uzaklık
  };
}

// ======================================================================
// Çok seviyeli (geometrik multigrid) ön koşullayıcılı çözüm
// ----------------------------------------------------------------------
// Voksel ızgarası her seviyede 2x kabalaştırılır. Kaba voksel, içindeki dolu
// ince vokseller oranında "yoğunluk" alır (rijitliği o oranda ölçeklenir); böylece
// ince cidarlı parçalar kaba seviyede olduğundan kalın görünmez.
// Ön koşullayıcı bir V-döngüsüdür: sönümlü Jacobi düzgünleştirme + kaba seviye
// düzeltmesi. En kaba seviye yaklaşık çözüldüğü için dış döngüde esnek (flexible)
// eşlenik gradyan kullanılır.
// ======================================================================

const OFFS = NODE_SIGNS.map(([sx, sy, sz]) => [(sx + 1) / 2, (sy + 1) / 2, (sz + 1) / 2]);

function makeLevel(nx, ny, nz, h, elems, weight) {
  const nnx = nx + 1, nny = ny + 1;
  const nNodes = nnx * nny * (nz + 1);
  const nEl = elems.length / 3;
  const dofs = new Int32Array(nEl * 24);
  for (let e = 0; e < nEl; e++) {
    const i = elems[e * 3], j = elems[e * 3 + 1], k = elems[e * 3 + 2];
    for (let a = 0; a < 8; a++) {
      const [ox, oy, oz] = OFFS[a];
      const n = i + ox + nnx * (j + oy + nny * (k + oz));
      for (let c = 0; c < 3; c++) dofs[e * 24 + a * 3 + c] = n * 3 + c;
    }
  }
  return { nx, ny, nz, h, elems, weight, dofs, nEl, nNodes, nDofs: nNodes * 3 };
}

function coarsenLevel(L) {
  const cnx = Math.ceil(L.nx / 2), cny = Math.ceil(L.ny / 2), cnz = Math.ceil(L.nz / 2);
  const wsum = new Float64Array(cnx * cny * cnz);
  for (let e = 0; e < L.nEl; e++) {
    const i = L.elems[e * 3] >> 1, j = L.elems[e * 3 + 1] >> 1, k = L.elems[e * 3 + 2] >> 1;
    wsum[i + cnx * (j + cny * k)] += L.weight[e];
  }
  const elems = [], weight = [];
  for (let k = 0; k < cnz; k++)
    for (let j = 0; j < cny; j++)
      for (let i = 0; i < cnx; i++) {
        const w = wsum[i + cnx * (j + cny * k)];
        if (w > 0) { elems.push(i, j, k); weight.push(w / 8); }
      }
  return makeLevel(cnx, cny, cnz, L.h * 2, Int32Array.from(elems), Float64Array.from(weight));
}

function levelDiag(L, KE, E, fixed) {
  const diag = new Float64Array(L.nDofs);
  for (let e = 0; e < L.nEl; e++) {
    const s = E * L.h * L.weight[e];
    for (let a = 0; a < 24; a++) diag[L.dofs[e * 24 + a]] += s * KE[a * 25];
  }
  const inv = new Float64Array(L.nDofs);
  for (let i = 0; i < L.nDofs; i++) inv[i] = fixed[i] || diag[i] === 0 ? 0 : 1 / diag[i];
  return inv;
}

function levelMatvec(L, KE, E, fixed, x, y) {
  if (L.stencil) return stencilMatvec(L.stencil, E * L.h, fixed, x, y);
  y.fill(0);
  const { dofs, weight, nEl } = L;
  const ue = new Float64Array(24);
  const base = E * L.h;
  for (let e = 0; e < nEl; e++) {
    const o = e * 24, s = base * weight[e];
    for (let a = 0; a < 24; a++) ue[a] = x[dofs[o + a]];
    for (let a = 0; a < 24; a++) {
      let v = 0;
      const row = a * 24;
      for (let b = 0; b < 24; b++) v += KE[row + b] * ue[b];
      y[dofs[o + a]] += s * v;
    }
  }
  for (let i = 0; i < y.length; i++) if (fixed[i]) y[i] = 0;
}

/** İnce düğüm → kaba düğümler arası üç-doğrusal aktarım tablosu (yalnızca aktif ince düğümler) */
function buildTransfer(Lf, Lc, activeFine) {
  const nnx = Lf.nx + 1, nny = Lf.ny + 1;
  const cnx = Lc.nx + 1, cny = Lc.ny + 1;
  const fine = [], idx = [], w = [];
  const opts = (i) => (i & 1 ? [[(i - 1) >> 1, 0.5], [(i + 1) >> 1, 0.5]] : [[i >> 1, 1]]);
  for (let n = 0; n < Lf.nNodes; n++) {
    if (!activeFine[n]) continue;
    const i = n % nnx, j = Math.floor(n / nnx) % nny, k = Math.floor(n / (nnx * nny));
    fine.push(n);
    let cnt = 0;
    for (const [I, wi] of opts(i))
      for (const [J, wj] of opts(j))
        for (const [K, wk] of opts(k)) { idx.push(I + cnx * (J + cny * K)); w.push(wi * wj * wk); cnt++; }
    for (; cnt < 8; cnt++) { idx.push(-1); w.push(0); }
  }
  return { fine: Int32Array.from(fine), idx: Int32Array.from(idx), w: Float64Array.from(w) };
}

function prolongAdd(T, xc, xf) {
  const { fine, idx, w } = T;
  for (let q = 0; q < fine.length; q++) {
    const f = fine[q] * 3;
    let a = 0, b = 0, c = 0;
    for (let t = q * 8; t < q * 8 + 8; t++) {
      const ci = idx[t];
      if (ci < 0) break;
      const ww = w[t], o = ci * 3;
      a += ww * xc[o]; b += ww * xc[o + 1]; c += ww * xc[o + 2];
    }
    xf[f] += a; xf[f + 1] += b; xf[f + 2] += c;
  }
}

function restrict(T, rf, rc) {
  rc.fill(0);
  const { fine, idx, w } = T;
  for (let q = 0; q < fine.length; q++) {
    const f = fine[q] * 3;
    const a = rf[f], b = rf[f + 1], c = rf[f + 2];
    for (let t = q * 8; t < q * 8 + 8; t++) {
      const ci = idx[t];
      if (ci < 0) break;
      const ww = w[t], o = ci * 3;
      rc[o] += ww * a; rc[o + 1] += ww * b; rc[o + 2] += ww * c;
    }
  }
}

/** Kaba seviyede sabit dof: sabit bir ince düğüme aktarım yapan her kaba düğüm */
function coarseFixed(T, fineFixed, nDofsC) {
  const fixed = new Uint8Array(nDofsC);
  const { fine, idx } = T;
  for (let q = 0; q < fine.length; q++) {
    const f = fine[q] * 3;
    for (let c = 0; c < 3; c++) {
      if (!fineFixed[f + c]) continue;
      for (let t = q * 8; t < q * 8 + 8; t++) {
        if (idx[t] < 0) break;
        fixed[idx[t] * 3 + c] = 1;
      }
    }
  }
  return fixed;
}

/**
 * En ince seviye için düğüm tabanlı matris-vektör çarpımı.
 * Bir düğümün çevresindeki 8 vokselin dolu/boş deseni (256 olasılık) o düğümün
 * 27 komşusuyla bağlantı katsayılarını tamamen belirler. Desenler bir kez hesaplanır;
 * çarpım düğüm başına ~243 işlem tutar (eleman tabanlıda ~576) ve her çıktı yalnızca
 * bir kez yazılır.
 */
function buildNodeStencil(grid, KE) {
  const { nx, ny, nz } = grid;
  const nnx = nx + 1, nny = ny + 1;
  const nodes = [], tableId = [];
  const cache = new Map(), tables = [];
  const localOf = (ox, oy, oz) => OFFS.findIndex(([a, b, c]) => a === ox && b === oy && c === oz);

  const makeTable = (mask) => {
    const coef = new Float64Array(27 * 9);
    for (let bit = 0; bit < 8; bit++) {
      if (!(mask & (1 << bit))) continue;
      const ex = (bit & 1) - 1, ey = ((bit >> 1) & 1) - 1, ez = ((bit >> 2) & 1) - 1;
      const a = localOf(-ex, -ey, -ez);
      for (let b = 0; b < 8; b++) {
        const [px, py, pz] = OFFS[b];
        const t = ex + px + 1 + 3 * (ey + py + 1) + 9 * (ez + pz + 1);
        for (let r = 0; r < 3; r++)
          for (let c = 0; c < 3; c++) coef[t * 9 + r * 3 + c] += KE[(a * 3 + r) * 24 + b * 3 + c];
      }
    }
    const offs = [], cs = [];
    for (let t = 0; t < 27; t++) {
      let nz2 = false;
      for (let q = 0; q < 9; q++) if (coef[t * 9 + q] !== 0) nz2 = true;
      if (!nz2) continue;
      const dx = (t % 3) - 1, dy = (Math.floor(t / 3) % 3) - 1, dz = Math.floor(t / 9) - 1;
      offs.push(dx + nnx * (dy + nny * dz));
      for (let q = 0; q < 9; q++) cs.push(coef[t * 9 + q]);
    }
    return { offs: Int32Array.from(offs), coef: Float64Array.from(cs) };
  };

  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        let mask = 0;
        for (let bit = 0; bit < 8; bit++) {
          const ex = (bit & 1) - 1, ey = ((bit >> 1) & 1) - 1, ez = ((bit >> 2) & 1) - 1;
          if (grid.isSolid(i + ex, j + ey, k + ez)) mask |= 1 << bit;
        }
        if (!mask) continue;
        let id = cache.get(mask);
        if (id === undefined) { id = tables.length; tables.push(makeTable(mask)); cache.set(mask, id); }
        nodes.push(i + nnx * (j + nny * k));
        tableId.push(id);
      }
  return { nodes: Int32Array.from(nodes), tableId: Uint16Array.from(tableId), tables };
}

function stencilMatvec(S, scale, fixed, x, y) {
  const { nodes, tableId, tables } = S;
  for (let q = 0; q < nodes.length; q++) {
    const n = nodes[q];
    const { offs, coef } = tables[tableId[q]];
    let y0 = 0, y1 = 0, y2 = 0;
    for (let t = 0, c = 0; t < offs.length; t++, c += 9) {
      const m = (n + offs[t]) * 3;
      const x0 = x[m], x1 = x[m + 1], x2 = x[m + 2];
      y0 += coef[c] * x0 + coef[c + 1] * x1 + coef[c + 2] * x2;
      y1 += coef[c + 3] * x0 + coef[c + 4] * x1 + coef[c + 5] * x2;
      y2 += coef[c + 6] * x0 + coef[c + 7] * x1 + coef[c + 8] * x2;
    }
    const o = n * 3;
    y[o] = fixed[o] ? 0 : scale * y0;
    y[o + 1] = fixed[o + 1] ? 0 : scale * y1;
    y[o + 2] = fixed[o + 2] ? 0 : scale * y2;
  }
}

function buildHierarchy(grid, fixed, KE, E, { coarsestElems = 150, maxLevels = 10 } = {}) {
  const elems = new Int32Array(grid.elems.length * 3);
  grid.elems.forEach(([i, j, k], e) => { elems[e * 3] = i; elems[e * 3 + 1] = j; elems[e * 3 + 2] = k; });
  const L0 = makeLevel(grid.nx, grid.ny, grid.nz, grid.h, elems, new Float64Array(grid.elems.length).fill(1));
  L0.fixed = fixed;
  L0.inv = levelDiag(L0, KE, E, fixed);
  L0.stencil = buildNodeStencil(grid, KE);
  const levels = [L0];
  while (levels.length < maxLevels) {
    const Lf = levels[levels.length - 1];
    if (Lf.nEl <= coarsestElems || Math.max(Lf.nx, Lf.ny, Lf.nz) < 3) break;
    const Lc = coarsenLevel(Lf);
    const active = new Uint8Array(Lf.nNodes);
    for (let d = 0; d < Lf.dofs.length; d += 3) active[Lf.dofs[d] / 3] = 1;
    Lf.T = buildTransfer(Lf, Lc, active);
    Lc.fixed = coarseFixed(Lf.T, Lf.fixed, Lc.nDofs);
    Lc.inv = levelDiag(Lc, KE, E, Lc.fixed);
    levels.push(Lc);
  }
  for (const L of levels) L.lmax = estimateLmax(L, KE, E);
  const last = levels[levels.length - 1];
  last.chol = denseCholesky(last, KE, E);
  for (const L of levels) {
    L.x = new Float64Array(L.nDofs);
    L.b = new Float64Array(L.nDofs);
    L.r = new Float64Array(L.nDofs);
    L.t = new Float64Array(L.nDofs);
  }
  return levels;
}

/** D^-1 A'nın en büyük özdeğeri (kuvvet iterasyonu, %10 güvenlik payıyla) */
function estimateLmax(L, KE, E, iters = 12) {
  const n = L.nDofs;
  let x = new Float64Array(n);
  // Deterministik "rastgele" başlangıç
  let seed = 12345;
  for (let i = 0; i < n; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    x[i] = L.inv[i] ? seed / 0x7fffffff - 0.5 : 0;
  }
  const y = new Float64Array(n);
  let lam = 1;
  for (let k = 0; k < iters; k++) {
    const nx = Math.sqrt(dot(x, x)) || 1;
    for (let i = 0; i < n; i++) x[i] /= nx;
    levelMatvec(L, KE, E, L.fixed, x, y);
    for (let i = 0; i < n; i++) y[i] *= L.inv[i];
    lam = dot(x, y);
    [x] = [Float64Array.from(y)];
  }
  return lam * 1.1;
}

/**
 * En kaba seviye için yoğun Cholesky ayrıştırması. Yalnızca serbest (sabit olmayan,
 * bir elemana bağlı) dof'lar alınır. Boyut sınırı aşılırsa null döner ve CG'ye düşülür.
 */
function denseCholesky(L, KE, E, maxDofs = 2500) {
  const map = new Int32Array(L.nDofs).fill(-1);
  let m = 0;
  for (let i = 0; i < L.nDofs; i++) if (L.inv[i] !== 0) map[i] = m++;
  if (m === 0 || m > maxDofs) return null;
  const A = new Float64Array(m * m);
  const base = E * L.h;
  for (let e = 0; e < L.nEl; e++) {
    const s = base * L.weight[e];
    for (let a = 0; a < 24; a++) {
      const I = map[L.dofs[e * 24 + a]];
      if (I < 0) continue;
      for (let b = 0; b < 24; b++) {
        const J = map[L.dofs[e * 24 + b]];
        if (J >= 0) A[I * m + J] += s * KE[a * 24 + b];
      }
    }
  }
  // Alt üçgen L (yerinde): A = L L^T
  let maxDiag = 0;
  for (let i = 0; i < m; i++) maxDiag = Math.max(maxDiag, A[i * m + i]);
  for (let j = 0; j < m; j++) {
    let d = A[j * m + j];
    for (let k = 0; k < j; k++) d -= A[j * m + k] ** 2;
    d = Math.sqrt(Math.max(d, maxDiag * 1e-12)); // sayısal güvenlik
    A[j * m + j] = d;
    for (let i = j + 1; i < m; i++) {
      let v = A[i * m + j];
      for (let k = 0; k < j; k++) v -= A[i * m + k] * A[j * m + k];
      A[i * m + j] = v / d;
    }
  }
  return { map, m, Lf: A, y: new Float64Array(m) };
}

function choleskySolve(C, b, x) {
  const { map, m, Lf, y } = C;
  x.fill(0);
  y.fill(0);
  for (let i = 0; i < map.length; i++) if (map[i] >= 0) y[map[i]] = b[i];
  for (let i = 0; i < m; i++) {
    let v = y[i];
    for (let k = 0; k < i; k++) v -= Lf[i * m + k] * y[k];
    y[i] = v / Lf[i * m + i];
  }
  for (let i = m - 1; i >= 0; i--) {
    let v = y[i];
    for (let k = i + 1; k < m; k++) v -= Lf[k * m + i] * y[k];
    y[i] = v / Lf[i * m + i];
  }
  for (let i = 0; i < map.length; i++) if (map[i] >= 0) x[i] = y[map[i]];
}

/** En kaba seviye: Jacobi ön koşullu CG ile yaklaşık çözüm (Cholesky mümkün değilse) */
function coarseSolve(L, KE, E, b, x, { tol = 1e-3, maxIter = 400 } = {}) {
  const n = L.nDofs, inv = L.inv;
  x.fill(0);
  const r = Float64Array.from(b), z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n);
  for (let i = 0; i < n; i++) z[i] = inv[i] * r[i];
  p.set(z);
  let rz = dot(r, z);
  const r0 = Math.sqrt(dot(r, r));
  if (r0 === 0) return;
  for (let it = 0; it < maxIter; it++) {
    levelMatvec(L, KE, E, L.fixed, p, q);
    const pq = dot(p, q);
    if (!(pq > 0)) break;
    const alpha = rz / pq;
    for (let i = 0; i < n; i++) { x[i] += alpha * p[i]; r[i] -= alpha * q[i]; }
    if (Math.sqrt(dot(r, r)) / r0 < tol) break;
    for (let i = 0; i < n; i++) z[i] = inv[i] * r[i];
    const rzNew = dot(r, z);
    const beta = rzNew / rz;
    rz = rzNew;
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
  }
}

/** Chebyshev düzgünleştirici (Jacobi ile ölçeklenmiş), x yerinde güncellenir */
function chebyshev(L, KE, E, x, b, degree, ratio, zeroStart) {
  const n = x.length, { inv, r, t } = L;
  const lmax = L.lmax, lmin = lmax / ratio;
  const theta = (lmax + lmin) / 2, delta = (lmax - lmin) / 2;
  const sigma = theta / delta;
  let rho = 1 / sigma;
  const d = L.d ?? (L.d = new Float64Array(n));
  // d0 = D^-1 (b - A x) / theta
  if (zeroStart) for (let i = 0; i < n; i++) d[i] = (inv[i] * b[i]) / theta;
  else {
    levelMatvec(L, KE, E, L.fixed, x, r);
    for (let i = 0; i < n; i++) d[i] = (inv[i] * (b[i] - r[i])) / theta;
  }
  if (zeroStart) x.fill(0);
  for (let k = 0; k < degree; k++) {
    for (let i = 0; i < n; i++) x[i] += d[i];
    if (k === degree - 1) break;
    levelMatvec(L, KE, E, L.fixed, x, r);
    const rhoNew = 1 / (2 * sigma - rho);
    for (let i = 0; i < n; i++) d[i] = rhoNew * rho * d[i] + ((2 * rhoNew) / delta) * inv[i] * (b[i] - r[i]);
    rho = rhoNew;
  }
}

function smooth(L, KE, E, x, b, steps, omegaF) {
  const { inv, r } = L;
  const omega = omegaF / L.lmax;
  for (let s = 0; s < steps; s++) {
    levelMatvec(L, KE, E, L.fixed, x, r);
    for (let i = 0; i < x.length; i++) x[i] += omega * inv[i] * (b[i] - r[i]);
  }
}

function vcycle(levels, l, KE, E, b, x, opts) {
  const L = levels[l];
  if (l === levels.length - 1) return L.chol ? choleskySolve(L.chol, b, x) : coarseSolve(L, KE, E, b, x, { tol: 1e-2, maxIter: 60 });
  const { nu1, nu2, omega, smoother, ratio } = opts;
  if (smoother === 'cheb') chebyshev(L, KE, E, x, b, nu1, ratio, true);
  else {
    // İlk düzgünleştirme adımı x=0'dan başlar: matvec gerekmez
    const w0 = omega / L.lmax;
    for (let i = 0; i < x.length; i++) x[i] = w0 * L.inv[i] * b[i];
    smooth(L, KE, E, x, b, nu1 - 1, omega);
  }
  levelMatvec(L, KE, E, L.fixed, x, L.r);
  for (let i = 0; i < x.length; i++) L.t[i] = b[i] - L.r[i];
  const C = levels[l + 1];
  restrict(L.T, L.t, C.b);
  for (let i = 0; i < C.nDofs; i++) if (C.fixed[i]) C.b[i] = 0;
  vcycle(levels, l + 1, KE, E, C.b, C.x, opts);
  prolongAdd(L.T, C.x, x);
  for (let i = 0; i < x.length; i++) if (L.fixed[i]) x[i] = 0;
  if (smoother === 'cheb') chebyshev(L, KE, E, x, b, nu2, ratio, false);
  else smooth(L, KE, E, x, b, nu2, omega);
}

export function solveMG(grid, { E, nu, fixed, forces, KE, tol = 1e-8, maxIter = 500, onProgress, mg = {} }) {
  const opts = { nu1: 2, nu2: 2, omega: 1.2, smoother: 'cheb', ratio: 20, ...mg };
  const levels = buildHierarchy(grid, fixed, KE, E, mg);
  const L0 = levels[0], n = L0.nDofs;
  const A = (x, y) => levelMatvec(L0, KE, E, fixed, x, y);

  const u = new Float64Array(n);
  const r = Float64Array.from(forces);
  for (let i = 0; i < n; i++) if (fixed[i] || L0.inv[i] === 0) r[i] = 0;
  const z = new Float64Array(n), p = new Float64Array(n), q = new Float64Array(n), rPrev = new Float64Array(n);
  const r0 = Math.sqrt(dot(r, r)) || 1;
  vcycle(levels, 0, KE, E, r, z, opts);
  p.set(z);
  let rz = dot(r, z);
  let it = 0, rel = 1;
  for (; it < maxIter; it++) {
    rel = Math.sqrt(dot(r, r)) / r0;
    if (onProgress) onProgress(it, rel);
    if (!(rel >= tol)) break;
    A(p, q);
    const alpha = rz / dot(p, q);
    rPrev.set(r);
    for (let i = 0; i < n; i++) { u[i] += alpha * p[i]; r[i] -= alpha * q[i]; }
    vcycle(levels, 0, KE, E, r, z, opts);
    // Esnek CG (Polak–Ribière): ön koşullayıcı her adımda tam aynı olmasa da kararlı
    let num = 0;
    for (let i = 0; i < n; i++) num += z[i] * (r[i] - rPrev[i]);
    const beta = Math.max(0, num / rz);
    rz = dot(r, z);
    for (let i = 0; i < n; i++) p[i] = z[i] + beta * p[i];
  }
  return { u, iterations: it, residual: rel, levels: levels.length };
}
