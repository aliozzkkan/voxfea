// Sınır koşulları: seçilen yüzlerden sabit serbestlik dereceleri ve düğüm kuvvetleri üretir.
import { DIRS } from './geometry.js';

export const G = 9.81;

export const LOAD_DIRECTIONS = [
  ['-z', 'Aşağı (yerçekimi yönü)'],
  ['+z', 'Yukarı'],
  ['+x', '+X yönünde'],
  ['-x', '−X yönünde'],
  ['+y', '+Y yönünde'],
  ['-y', '−Y yönünde'],
  ['normal', 'Yüzeye dik (bastırır)'],
];

const VEC = { '-z': [0, 0, -1], '+z': [0, 0, 1], '+x': [1, 0, 0], '-x': [-1, 0, 0], '+y': [0, 1, 0], '-y': [0, -1, 0] };

export function groupFaceIndices(surf, g) {
  const out = [];
  for (const k of g.keys) {
    const i = surf.index.get(k);
    if (i !== undefined) out.push(i);
  }
  return out;
}

/** Bir yük grubunun bir yüze uyguladığı kuvvetin birim yönü */
export function loadDir(g, face) {
  return g.direction === 'normal' ? DIRS[face.d].map((v) => -v) : VEC[g.direction];
}

/**
 * groups: [{ type: 'fixed'|'load', keys: Set<faceKey>, kg, direction }]
 * Yük, seçilen alana eşit dağıtılır (her yüz F/n, her köşe düğümüne 1/4).
 * bcNode: düğüm bayrakları, 1 = sabit, 2 = yüklü (gerilme tekilliği uyarısı için)
 */
export function assemble(grid, surf, groups, { gravity = false, density = 0 } = {}) {
  const fixed = new Uint8Array(grid.nDofs);
  const forces = new Float64Array(grid.nDofs);
  const bcNode = new Uint8Array(grid.nNodes);
  let totalN = 0, fixedFaces = 0;

  for (const g of groups) {
    const idx = groupFaceIndices(surf, g);
    if (!idx.length) continue;
    if (g.type === 'fixed') {
      fixedFaces += idx.length;
      for (const fi of idx)
        for (const n of surf.faces[fi].nodes) {
          fixed[n * 3] = fixed[n * 3 + 1] = fixed[n * 3 + 2] = 1;
          bcNode[n] |= 1;
        }
    } else {
      const F = Math.max(0, g.kg) * G;
      totalN += F;
      const per = F / idx.length / 4;
      for (const fi of idx) {
        const f = surf.faces[fi];
        const v = loadDir(g, f);
        for (const n of f.nodes) {
          for (let c = 0; c < 3; c++) forces[n * 3 + c] += per * v[c];
          bcNode[n] |= 2;
        }
      }
    }
  }

  let weightN = 0;
  if (gravity && density > 0) {
    // yoğunluk g/cm³ → kg/mm³ = 1e-6
    const w = density * 1e-6 * grid.h ** 3 * G;
    weightN = w * grid.elems.length;
    const { dofs } = grid;
    for (let e = 0; e < grid.elems.length; e++)
      for (let a = 0; a < 8; a++) forces[dofs[e * 24 + a * 3 + 2]] -= w / 8;
  }
  return { fixed, forces, bcNode, totalN, weightN, fixedFaces };
}
