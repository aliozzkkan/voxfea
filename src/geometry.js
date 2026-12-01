// Geometri: hazır şablonlar, STL okuma, vokselleştirme ve yüzey çıkarma.
// Eksenler: x uzunluk, y genişlik, z yukarı. Birim: mm.

export const DIRS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];

// Her yön için yüzeyin 4 köşesi (birim küpte), dışarıdan bakınca saat yönünün tersine
export const FACE_CORNERS = [
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]],
  [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
];

/**
 * thin  : en ince kısımda kaç voksel olsun (şablonlar)
 * span  : en uzun kenarda kaç voksel olsun (STL)
 * maxVox: üst sınır; aşılırsa voksel büyütülür
 */
export const RESOLUTIONS = {
  kaba: { label: 'Kaba', thin: 2, span: 35, maxVox: 12000 },
  orta: { label: 'Orta', thin: 3, span: 55, maxVox: 35000 },
  ince: { label: 'İnce', thin: 4, span: 80, maxVox: 80000 },
};

const pos = (v) => (v > 0 ? null : 'Tüm ölçüler sıfırdan büyük olmalı.');

export const TEMPLATES = {
  lbracket: {
    name: 'L braket (raf desteği)',
    description: 'Duvara vidalanan, ucuna yük asılan L şeklinde braket.',
    params: [
      { key: 'A', label: 'Kol uzunluğu', value: 80 },
      { key: 'B', label: 'Duvar ayağı', value: 60 },
      { key: 'w', label: 'Genişlik', value: 25 },
      { key: 't', label: 'Kalınlık', value: 4 },
      { key: 'r', label: 'İç köşe radyüsü', value: 6, min: 0 },
    ],
    size: (p) => [p.A, p.w, p.B],
    thin: (p) => Math.min(p.t, p.w),
    validate: (p) =>
      pos(Math.min(p.A, p.B, p.w, p.t)) ??
      (p.t >= Math.min(p.A, p.B) ? 'Kalınlık kollardan küçük olmalı.' : null) ??
      (p.r < 0 || p.t + p.r > Math.min(p.A, p.B) ? 'Radyüs kollara sığmıyor.' : null),
    inside: (x, y, z, p) => {
      if (x <= p.t || z >= p.B - p.t) return true;
      const cx = p.t + p.r, cz = p.B - p.t - p.r;
      if (p.r > 0 && x <= cx && z >= cz) return (x - cx) ** 2 + (z - cz) ** 2 >= p.r ** 2;
      return false;
    },
    defaults: [
      { type: 'fixed', name: 'Duvar', select: { dir: 0, at: 'min' } },
      { type: 'load', name: 'Uçtaki yük', select: { dir: 1, at: 'max' }, kg: 5, direction: '-z' },
    ],
  },
  beam: {
    name: 'Konsol kiriş',
    description: 'Bir ucu duvara gömülü, diğer ucundan yük asılan dolu kiriş.',
    params: [
      { key: 'L', label: 'Uzunluk', value: 120 },
      { key: 'b', label: 'Genişlik', value: 20 },
      { key: 't', label: 'Yükseklik', value: 10 },
    ],
    size: (p) => [p.L, p.b, p.t],
    thin: (p) => Math.min(p.b, p.t),
    validate: (p) => pos(Math.min(p.L, p.b, p.t)),
    inside: () => true,
    defaults: [
      { type: 'fixed', name: 'Duvar', select: { dir: 0, at: 'min' } },
      { type: 'load', name: 'Uçtaki yük', select: { dir: 1, at: 'max' }, kg: 10, direction: '-z' },
    ],
  },
  tube: {
    name: 'Kutu profil',
    description: 'İçi boş kare/dikdörtgen profil, konsol olarak yüklenmiş.',
    params: [
      { key: 'L', label: 'Uzunluk', value: 150 },
      { key: 'B', label: 'Dış genişlik', value: 30 },
      { key: 'H', label: 'Dış yükseklik', value: 30 },
      { key: 's', label: 'Et kalınlığı', value: 2 },
    ],
    size: (p) => [p.L, p.B, p.H],
    thin: (p) => p.s,
    validate: (p) =>
      pos(Math.min(p.L, p.B, p.H, p.s)) ?? (2 * p.s >= Math.min(p.B, p.H) ? 'Et kalınlığı çok büyük.' : null),
    inside: (x, y, z, p) => !(y > p.s && y < p.B - p.s && z > p.s && z < p.H - p.s),
    defaults: [
      { type: 'fixed', name: 'Duvar', select: { dir: 0, at: 'min' } },
      { type: 'load', name: 'Uçtaki yük', select: { dir: 1, at: 'max' }, kg: 30, direction: '-z' },
    ],
  },
  shelf: {
    name: 'Raf tahtası',
    description: 'İki ucundan sabitlenmiş, üstüne yük konan raf.',
    material: 'pine',
    params: [
      { key: 'L', label: 'Uzunluk', value: 600 },
      { key: 'W', label: 'Derinlik', value: 200 },
      { key: 't', label: 'Kalınlık', value: 18 },
    ],
    size: (p) => [p.L, p.W, p.t],
    thin: (p) => p.t,
    validate: (p) => pos(Math.min(p.L, p.W, p.t)),
    inside: () => true,
    defaults: [
      { type: 'fixed', name: 'Sol destek', select: { dir: 0, at: 'min' } },
      { type: 'fixed', name: 'Sağ destek', select: { dir: 1, at: 'max' } },
      { type: 'load', name: 'Raftaki eşyalar', select: { dir: 5, at: 'max' }, kg: 25, direction: '-z' },
    ],
  },
  plate: {
    name: 'Delikli plaka',
    description: 'Ortasında delik olan, iki ucundan çekilen plaka. Delik kenarında gerilme yığılır.',
    params: [
      { key: 'L', label: 'Uzunluk', value: 120 },
      { key: 'W', label: 'Genişlik', value: 50 },
      { key: 't', label: 'Kalınlık', value: 5 },
      { key: 'D', label: 'Delik çapı', value: 16 },
    ],
    size: (p) => [p.L, p.W, p.t],
    thin: (p) => Math.min(p.t, (p.W - p.D) / 2),
    validate: (p) =>
      pos(Math.min(p.L, p.W, p.t, p.D)) ?? (p.D >= Math.min(p.W, p.L) ? 'Delik plakadan küçük olmalı.' : null),
    inside: (x, y, z, p) => (x - p.L / 2) ** 2 + (y - p.W / 2) ** 2 >= (p.D / 2) ** 2,
    defaults: [
      { type: 'fixed', name: 'Sol uç', select: { dir: 0, at: 'min' } },
      { type: 'load', name: 'Çekme kuvveti', select: { dir: 1, at: 'max' }, kg: 300, direction: '+x' },
    ],
  },
};

export function templateDefaults(key) {
  return Object.fromEntries(TEMPLATES[key].params.map((p) => [p.key, p.value]));
}

const countSolid = (s) => { let c = 0; for (let i = 0; i < s.length; i++) c += s[i]; return c; };

export function voxelizeTemplate(tpl, p, h) {
  const [X, Y, Z] = tpl.size(p);
  const nx = Math.max(1, Math.round(X / h)), ny = Math.max(1, Math.round(Y / h)), nz = Math.max(1, Math.round(Z / h));
  const solid = new Uint8Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    const z = ((k + 0.5) / nz) * Z;
    for (let j = 0; j < ny; j++) {
      const y = ((j + 0.5) / ny) * Y;
      for (let i = 0; i < nx; i++) {
        if (tpl.inside(((i + 0.5) / nx) * X, y, z, p)) solid[i + nx * (j + ny * k)] = 1;
      }
    }
  }
  return { nx, ny, nz, h, solid };
}

/** Çözünürlüğe göre voksel boyunu seç; üst sınır aşılırsa vokseli büyüt */
function fitToBudget(make, h0, maxVox) {
  let h = h0, v;
  for (let tries = 0; tries < 8; tries++) {
    v = make(h);
    v.count = countSolid(v.solid);
    if (v.count <= maxVox) return v;
    h *= Math.cbrt(v.count / maxVox) * 1.03;
  }
  return v;
}

export function chooseTemplateGrid(tpl, p, res) {
  const R = RESOLUTIONS[res];
  const [X, Y, Z] = tpl.size(p);
  // İnce kısım + uzun kenar sınırı: çok uzun parçalarda voksel sayısı patlamasın
  const thin = tpl.thin(p);
  const h0 = Math.max(thin / R.thin, Math.max(X, Y, Z) / (R.span * 4));
  // Voksel boyunu en ince ölçünün tam bölenine yuvarla: 2 mm'lik bir cidar 1,15 mm'lik
  // vokselle 2,3 mm ya da 1,15 mm olur; tam bölenle tam 2 voksel olur.
  const snap = (h) => thin / Math.max(1, Math.floor(thin / h + 1e-9));
  return fitToBudget((h) => voxelizeTemplate(tpl, p, snap(h)), h0, R.maxVox);
}

// ---------- STL ----------

/** Binary ya da ASCII STL → Float32Array (üçgen başına 9 sayı) */
export function parseSTL(buffer) {
  const dv = new DataView(buffer);
  if (buffer.byteLength >= 84) {
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === buffer.byteLength) {
      const tris = new Float32Array(n * 9);
      for (let t = 0; t < n; t++) {
        const off = 84 + t * 50 + 12;
        for (let v = 0; v < 9; v++) tris[t * 9 + v] = dv.getFloat32(off + v * 4, true);
      }
      return tris;
    }
  }
  const text = new TextDecoder().decode(buffer);
  const nums = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let m;
  while ((m = re.exec(text))) nums.push(+m[1], +m[2], +m[3]);
  if (!nums.length || nums.length % 9 || nums.some((v) => !Number.isFinite(v)))
    throw new Error('STL dosyası okunamadı. Dosya bozuk ya da STL değil.');
  return Float32Array.from(nums);
}

export function stlBounds(tris) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const v = tris[i + c];
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
  return { min, max, size: max.map((v, c) => v - min[c]) };
}

/**
 * Işın atma ile vokselleştirme: her (x,y) sütunu boyunca dikey bir ışın gönderilir,
 * üçgenlerle kesişme noktaları sıralanır ve çiftler arası "içeri" sayılır.
 * Işının tam kenara denk gelmemesi için sütun merkezleri çok az kaydırılır.
 */
export function voxelizeTriangles(tris, h) {
  const b = stlBounds(tris);
  const nx = Math.max(1, Math.ceil(b.size[0] / h)), ny = Math.max(1, Math.ceil(b.size[1] / h)), nz = Math.max(1, Math.ceil(b.size[2] / h));
  // Izgarayı parçaya ortala: taşan kısım iki yana eşit dağılsın, kesit simetrik kalsın
  const min = [nx, ny, nz].map((n, c) => b.min[c] - (n * h - b.size[c]) / 2);
  const cols = new Array(nx * ny);
  const jx = h * 1.234e-4, jy = h * 2.718e-4;
  for (let t = 0; t < tris.length; t += 9) {
    const x1 = tris[t], y1 = tris[t + 1], z1 = tris[t + 2];
    const x2 = tris[t + 3], y2 = tris[t + 4], z2 = tris[t + 5];
    const x3 = tris[t + 6], y3 = tris[t + 7], z3 = tris[t + 8];
    const d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
    if (Math.abs(d) < 1e-12) continue; // dikey üçgen, dikey ışınla kesişmez
    const i0 = Math.max(0, Math.ceil((Math.min(x1, x2, x3) - min[0] - jx) / h - 0.5));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(x1, x2, x3) - min[0] - jx) / h - 0.5));
    const j0 = Math.max(0, Math.ceil((Math.min(y1, y2, y3) - min[1] - jy) / h - 0.5));
    const j1 = Math.min(ny - 1, Math.floor((Math.max(y1, y2, y3) - min[1] - jy) / h - 0.5));
    for (let j = j0; j <= j1; j++) {
      const py = min[1] + (j + 0.5) * h + jy;
      for (let i = i0; i <= i1; i++) {
        const px = min[0] + (i + 0.5) * h + jx;
        const l1 = ((y2 - y3) * (px - x3) + (x3 - x2) * (py - y3)) / d;
        const l2 = ((y3 - y1) * (px - x3) + (x1 - x3) * (py - y3)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < 0 || l2 < 0 || l3 < 0) continue;
        const z = l1 * z1 + l2 * z2 + l3 * z3;
        (cols[i + nx * j] ??= []).push(z);
      }
    }
  }
  const solid = new Uint8Array(nx * ny * nz);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const zs = cols[i + nx * j];
      if (!zs) continue;
      zs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < zs.length; q += 2) {
        const k0 = Math.max(0, Math.ceil((zs[q] - min[2]) / h - 0.5));
        const k1 = Math.min(nz - 1, Math.floor((zs[q + 1] - min[2]) / h - 0.5));
        for (let k = k0; k <= k1; k++) solid[i + nx * (j + ny * k)] = 1;
      }
    }
  return { nx, ny, nz, h, solid };
}

export function chooseStlGrid(tris, res) {
  const R = RESOLUTIONS[res];
  const { size } = stlBounds(tris);
  return fitToBudget((h) => voxelizeTriangles(tris, h), Math.max(...size) / R.span, R.maxVox);
}

/** Birbirine değmeyen parçacıklardan yalnızca en büyüğünü bırakır. Silinen voksel sayısını döner. */
export function keepLargestComponent(v) {
  const { nx, ny, nz, solid } = v;
  const label = new Int32Array(solid.length).fill(-1);
  const sizes = [];
  const stack = [];
  for (let s = 0; s < solid.length; s++) {
    if (!solid[s] || label[s] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    label[s] = id;
    stack.push(s);
    while (stack.length) {
      const e = stack.pop();
      size++;
      const i = e % nx, j = Math.floor(e / nx) % ny, k = Math.floor(e / (nx * ny));
      const nb = [
        i > 0 ? e - 1 : -1, i < nx - 1 ? e + 1 : -1,
        j > 0 ? e - nx : -1, j < ny - 1 ? e + nx : -1,
        k > 0 ? e - nx * ny : -1, k < nz - 1 ? e + nx * ny : -1,
      ];
      for (const n of nb) if (n >= 0 && solid[n] && label[n] < 0) { label[n] = id; stack.push(n); }
    }
    sizes.push(size);
  }
  if (sizes.length <= 1) return 0;
  const keep = sizes.indexOf(Math.max(...sizes));
  let removed = 0;
  for (let s = 0; s < solid.length; s++)
    if (solid[s] && label[s] !== keep) { solid[s] = 0; removed++; }
  v.count = (v.count ?? 0) - removed;
  return removed;
}

// ---------- Yüzeyler ve seçim ----------

export const faceKey = (grid, i, j, k, d) => ((k * grid.ny + j) * grid.nx + i) * 6 + d;

/** Parçanın dış yüzeyindeki tüm voksel yüzleri */
export function surfaceFaces(grid) {
  const faces = [];
  const index = new Map();
  const { h } = grid;
  grid.elems.forEach(([i, j, k], e) => {
    for (let d = 0; d < 6; d++) {
      const [di, dj, dk] = DIRS[d];
      if (grid.isSolid(i + di, j + dj, k + dk)) continue;
      const nodes = FACE_CORNERS[d].map(([a, b, c]) => grid.node(i + a, j + b, k + c));
      const center = [(i + 0.5) * h, (j + 0.5) * h, (k + 0.5) * h];
      const axis = d >> 1;
      center[axis] += (d & 1 ? 0.5 : -0.5) * h;
      const key = faceKey(grid, i, j, k, d);
      index.set(key, faces.length);
      faces.push({ e, i, j, k, d, nodes, center, key });
    }
  });
  return { faces, index, area: h * h };
}

/** Tıklanan yüzle aynı düzlemde olan ve ona bağlı tüm yüzler (CAD'deki "yüz seç" gibi) */
export function floodPlane(grid, surf, start) {
  const f0 = surf.faces[start];
  const axis = f0.d >> 1;
  const steps = [];
  for (let a = 0; a < 3; a++) if (a !== axis) for (const s of [-1, 1]) { const o = [0, 0, 0]; o[a] = s; steps.push(o); }
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const f = surf.faces[stack.pop()];
    for (const [a, b, c] of steps) {
      const i = f.i + a, j = f.j + b, k = f.k + c;
      if (i < 0 || j < 0 || k < 0 || i >= grid.nx || j >= grid.ny || k >= grid.nz) continue;
      const idx = surf.index.get(faceKey(grid, i, j, k, f.d));
      if (idx !== undefined && !seen.has(idx)) { seen.add(idx); stack.push(idx); }
    }
  }
  return [...seen];
}

/** Tıklanan noktanın çevresindeki (yarıçap r) ve aynı tarafa bakan yüzler */
export function brushSelect(surf, start, r) {
  const f0 = surf.faces[start];
  const n0 = DIRS[f0.d];
  const out = [];
  surf.faces.forEach((f, idx) => {
    const n = DIRS[f.d];
    if (n[0] * n0[0] + n[1] * n0[1] + n[2] * n0[2] < 0) return;
    const dx = f.center[0] - f0.center[0], dy = f.center[1] - f0.center[1], dz = f.center[2] - f0.center[2];
    if (dx * dx + dy * dy + dz * dz <= r * r) out.push(idx);
  });
  return out;
}

/** Şablon varsayılanları için: belirli yöne bakan ve en uçtaki düzlemde olan yüzler */
export function selectBySpec(surf, { dir, at }) {
  const axis = dir >> 1;
  let best = at === 'min' ? Infinity : -Infinity;
  for (const f of surf.faces)
    if (f.d === dir) best = at === 'min' ? Math.min(best, f.center[axis]) : Math.max(best, f.center[axis]);
  const tol = 1e-6 * (Math.abs(best) + 1);
  const out = [];
  surf.faces.forEach((f, idx) => { if (f.d === dir && Math.abs(f.center[axis] - best) <= tol) out.push(idx); });
  return out;
}
