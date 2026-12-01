import { Viewer } from './viewer.js';
import {
  TEMPLATES, RESOLUTIONS, templateDefaults, chooseTemplateGrid, chooseStlGrid, parseSTL, stlBounds,
  keepLargestComponent, surfaceFaces, floodPlane, brushSelect, selectBySpec, DIRS,
} from './geometry.js';
import { VoxelGrid } from './solver.js';
import { assemble, groupFaceIndices, loadDir, LOAD_DIRECTIONS, G } from './bc.js';
import { MATERIALS } from './materials.js';
import { colormap, gradientCSS } from './colors.js';

const $ = (id) => document.getElementById(id);
const TOL = 1e-6; // çok seviyeli çözücüde sonuçları %0,00001'den az etkiler

// ---------- Biçimlendirme ----------
const num = (v, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
const smart = (v) => {
  const a = Math.abs(v);
  return num(v, a === 0 ? 0 : a < 0.01 ? 4 : a < 1 ? 3 : a < 100 ? 2 : a < 1000 ? 1 : 0);
};
const mass = (g) => (g >= 1000 ? `${num(g / 1000, 2)} kg` : `${num(g, g < 10 ? 1 : 0)} g`);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- Durum ----------
const state = {
  source: 'template',
  tplKey: 'lbracket',
  params: templateDefaults('lbracket'),
  stl: null, // { tris, name }
  unit: 1,
  res: 'orta',
  matId: 'steel',
  custom: { ...MATERIALS.find((m) => m.id === 'custom') },
  groups: [],
  nextId: 1,
  activeId: null,
  tool: 'plane',
  brushPct: 20,
  gravity: false,
  model: null,
  results: null,
  stale: false,
  mode: 'setup',
  field: 'vm',
  deform: 100,
  animate: false,
  worker: null,
};

const viewer = new Viewer($('viewport'));
const material = () => (state.matId === 'custom' ? { ...state.custom, name: 'Özel malzeme' } : MATERIALS.find((m) => m.id === state.matId));

// ---------- Bildirim ----------
let toastTimer;
function toast(msg, ms = 3500) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- 1. Parça ----------
function initPart() {
  const sel = $('tpl');
  for (const [k, t] of Object.entries(TEMPLATES)) sel.add(new Option(t.name, k));
  sel.value = state.tplKey;
  sel.addEventListener('change', () => setTemplate(sel.value));

  $('srcSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    setSource(b.dataset.src);
  });
  $('resSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.res = b.dataset.res;
    segOn('resSeg', b);
    rebuild();
  });
  $('unit').addEventListener('change', (e) => { state.unit = +e.target.value; rebuild({ fit: true }); });

  const file = $('file'), drop = $('drop');
  file.addEventListener('change', () => file.files[0] && loadFile(file.files[0]));
  for (const el of [drop, $('viewport')]) {
    el.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    el.addEventListener('dragleave', () => drop.classList.remove('over'));
    el.addEventListener('drop', (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      const f = e.dataTransfer.files[0];
      if (f) loadFile(f);
    });
  }
}

function segOn(segId, btn) {
  for (const b of $(segId).querySelectorAll('button')) b.classList.toggle('on', b === btn);
}

function setSource(src) {
  state.source = src;
  segOn('srcSeg', $('srcSeg').querySelector(`[data-src=${src}]`));
  $('tplPane').hidden = src !== 'template';
  $('stlPane').hidden = src !== 'stl';
  if (src === 'template') setTemplate(state.tplKey);
  else { state.groups = []; rebuild({ fit: true }); }
}

function setTemplate(key) {
  state.tplKey = key;
  state.params = templateDefaults(key);
  const tpl = TEMPLATES[key];
  $('tplDesc').textContent = tpl.description;
  const box = $('params');
  box.innerHTML = '';
  for (const p of tpl.params) {
    const lab = document.createElement('label');
    lab.className = 'field';
    lab.innerHTML = `${esc(p.label)} <span class="unit-in"><input type="number" min="${p.min ?? 0.1}" step="any" value="${p.value}" /><i>mm</i></span>`;
    lab.querySelector('input').addEventListener('input', (e) => {
      state.params[p.key] = parseFloat(e.target.value);
      debouncedRebuild();
    });
    box.append(lab);
  }
  setMaterial(tpl.material ?? 'steel');
  state.groups = tpl.defaults.map((d) => newGroup(d.type, d));
  rebuild({ fit: true });
}

async function loadFile(f) {
  if (!/\.stl$/i.test(f.name)) return toast('Şimdilik yalnızca STL dosyaları destekleniyor.');
  try {
    const tris = parseSTL(await f.arrayBuffer());
    state.stl = { tris, name: f.name };
    $('dropText').innerHTML = `<b>${esc(f.name)}</b><br><small>${(tris.length / 9).toLocaleString('tr-TR')} üçgen · değiştirmek için tıklayın</small>`;
    // Birimi tahmin et: çok küçükse büyük ihtimalle metre
    const span = Math.max(...stlBounds(tris).size);
    if (span < 2) { state.unit = 1000; $('unit').value = '1000'; }
    if (state.source !== 'stl') { state.source = 'stl'; segOn('srcSeg', $('srcSeg').querySelector('[data-src=stl]')); $('tplPane').hidden = true; $('stlPane').hidden = false; }
    state.groups = [];
    rebuild({ fit: true });
    toast('Parça yüklendi. Şimdi sabit yüzey ve yük ekleyin.');
  } catch (err) {
    toast(err.message);
  }
}

let rebuildTimer;
function debouncedRebuild() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => rebuild(), 300);
}

function rebuild({ fit = false } = {}) {
  const info = $('partInfo');
  info.className = 'info';
  let vox;
  if (state.source === 'template') {
    const tpl = TEMPLATES[state.tplKey];
    const p = state.params;
    if (Object.values(p).some((v) => !Number.isFinite(v))) return showPartError('Lütfen tüm ölçüleri girin.');
    const err = tpl.validate(p);
    if (err) return showPartError(err);
    vox = chooseTemplateGrid(tpl, p, state.res);
    vox.thinRatio = tpl.thin(p) / vox.h;
  } else {
    if (!state.stl) {
      state.model = null;
      viewer.clear();
      showEmpty('Bir STL dosyası seçin ya da buraya sürükleyin.');
      info.textContent = '';
      renderGroups();
      updateSolveState();
      return;
    }
    const tris = state.unit === 1 ? state.stl.tris : state.stl.tris.map((v) => v * state.unit);
    vox = chooseStlGrid(tris, state.res);
    vox.realSize = stlBounds(tris).size;
  }
  const removed = keepLargestComponent(vox);
  const grid = new VoxelGrid(vox.nx, vox.ny, vox.nz, vox.h, vox.solid);
  if (!grid.elems.length) return showPartError('Parça vokselleştirilemedi. Dosyanın kapalı bir hacim olduğundan emin olun.');
  const surf = surfaceFaces(grid);
  const sig = `${grid.nx},${grid.ny},${grid.nz},${grid.h}`;
  const prevSig = state.model?.sig;
  const size = [grid.nx * grid.h, grid.ny * grid.h, grid.nz * grid.h];
  const realSize = vox.realSize ?? (state.source === 'template' ? TEMPLATES[state.tplKey].size(state.params) : size);
  state.model = { grid, surf, sig, removed, thinRatio: vox.thinRatio, size, realSize };

  // Seçimleri yeni geometriye taşı
  let lost = false;
  for (const g of state.groups) {
    if (g.spec) g.keys = new Set(selectBySpec(surf, g.spec).map((i) => surf.faces[i].key));
    else if (g.sig !== sig) { if (g.keys.size) lost = true; g.keys = new Set(); g.sig = sig; }
  }
  if (lost && prevSig) toast('Geometri değiştiği için elle seçilen yüzeyler sıfırlandı. Lütfen yeniden seçin.');

  $('empty').hidden = true;
  viewer.setModel(grid, surf);
  if (fit) viewer.fit('iso');
  clearResults();
  renderPartInfo();
  renderGroups();
  paint();
  updateSolveState();
}

function showPartError(msg) {
  const info = $('partInfo');
  info.className = 'info err';
  info.textContent = msg;
}

function showEmpty(msg) {
  const e = $('empty');
  e.textContent = msg;
  e.hidden = false;
}

function renderPartInfo() {
  const { grid, removed, thinRatio, realSize: size } = state.model;
  const m = material();
  const grams = grid.elems.length * grid.h ** 3 * m.density * 1e-3;
  const info = $('partInfo');
  let txt = `${size.map((v) => num(v, v < 10 ? 1 : 0)).join(' × ')} mm · ${grid.elems.length.toLocaleString('tr-TR')} voksel (${smart(grid.h)} mm) · ${mass(grams)}`;
  if (thinRatio !== undefined && thinRatio < 1.6) {
    info.className = 'info warn';
    txt += '. En ince kısım çok az voksele düşüyor; sonuç kaba olabilir, çözünürlüğü artırın.';
  }
  if (removed) txt += `. Ana parçaya bağlı olmayan ${removed.toLocaleString('tr-TR')} voksel çıkarıldı.`;
  info.textContent = txt;
}

// ---------- 2. Malzeme ----------
function initMaterial() {
  const sel = $('mat');
  for (const m of MATERIALS) sel.add(new Option(m.name, m.id));
  sel.addEventListener('change', () => setMaterial(sel.value));
  for (const inp of $('customMat').querySelectorAll('input')) {
    inp.value = state.custom[inp.dataset.k];
    inp.addEventListener('input', () => {
      state.custom[inp.dataset.k] = parseFloat(inp.value);
      renderMaterial();
      markStale();
    });
  }
  setMaterial(state.matId);
}

function setMaterial(id) {
  state.matId = id;
  $('mat').value = id;
  $('customMat').hidden = id !== 'custom';
  renderMaterial();
  if (state.model) renderPartInfo();
  markStale();
}

function renderMaterial() {
  const m = material();
  $('matInfo').innerHTML =
    `E = ${num(m.E / 1000, 1)} GPa · Akma ${num(m.yield, 0)} MPa · ${num(m.density, 2)} g/cm³` +
    (m.note ? `<br><span class="warn">${esc(m.note)}</span>` : '');
}

// ---------- 3. Sabitleme ve yükler ----------
function newGroup(type, d = {}) {
  const n = state.groups.filter((g) => g.type === type).length + 1;
  return {
    id: state.nextId++,
    type,
    name: d.name ?? (type === 'fixed' ? `Sabit yüzey ${n}` : `Yük ${n}`),
    spec: d.select ?? null,
    keys: new Set(),
    sig: state.model?.sig,
    kg: d.kg ?? 10,
    direction: d.direction ?? '-z',
  };
}

function initGroups() {
  $('addFixed').addEventListener('click', () => addGroup('fixed'));
  $('addLoad').addEventListener('click', () => addGroup('load'));
  $('gravity').addEventListener('change', (e) => { state.gravity = e.target.checked; markStale(); });
  $('pickDone').addEventListener('click', () => setActive(null));
  $('toolSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.tool = b.dataset.tool;
    segOn('toolSeg', b);
    $('brushWrap').hidden = state.tool !== 'brush';
  });
  $('brushR').addEventListener('input', (e) => { state.brushPct = +e.target.value; });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.activeId) setActive(null); });
}

function addGroup(type) {
  if (!state.model) return toast('Önce bir parça seçin.');
  const g = newGroup(type);
  state.groups.push(g);
  setActive(g.id);
}

function setActive(id) {
  state.activeId = id;
  if (id) setMode('setup');
  const g = state.groups.find((x) => x.id === id);
  $('pickbar').hidden = !g;
  $('viewport').classList.toggle('picking', !!g);
  if (g) {
    $('pickTitle').textContent = `${g.name}: yüzey seçin`;
    $('pickDot').className = `dot ${g.type}`;
  }
  renderGroups();
  paint();
}

function brushRadius() {
  const span = Math.max(...state.model.size);
  return (span * state.brushPct) / 200;
}

function onPick(hit) {
  if (!state.model) return;
  const { grid, surf } = state.model;
  const g = state.groups.find((x) => x.id === state.activeId);
  if (!g) {
    // Seçim modunda değilken bir gruba ait yüze tıklanırsa o grubu düzenlemeye aç
    if (state.mode !== 'setup') return;
    const key = surf.faces[hit.face].key;
    const owner = state.groups.find((x) => x.keys.has(key));
    if (owner) setActive(owner.id);
    return;
  }
  const idx = state.tool === 'plane' ? floodPlane(grid, surf, hit.face) : brushSelect(surf, hit.face, brushRadius());
  const keys = idx.map((i) => surf.faces[i].key);
  const remove = g.keys.has(surf.faces[hit.face].key);
  if (g.spec) { g.spec = null; g.sig = state.model.sig; }
  for (const k of keys) {
    if (remove) g.keys.delete(k);
    else {
      g.keys.add(k);
      for (const o of state.groups) if (o !== g && o.keys.has(k)) { o.keys.delete(k); o.spec = null; o.sig = state.model.sig; }
    }
  }
  markStale();
  renderGroups();
  paint();
}

function renderGroups() {
  const box = $('groups');
  box.innerHTML = '';
  if (!state.groups.length) {
    box.innerHTML = `<p class="info">Parçanın nereden tutulduğunu (sabit yüzey) ve nereden yüklendiğini (yük) seçin.</p>`;
  }
  const area = state.model?.surf.area ?? 0;
  for (const g of state.groups) {
    const nFaces = state.model ? groupFaceIndices(state.model.surf, g).length : 0;
    const el = document.createElement('div');
    el.className = `group ${g.type}${g.id === state.activeId ? ' active' : ''}`;
    el.innerHTML = `
      <div class="ghead"><span class="dot ${g.type}"></span><input value="${esc(g.name)}" aria-label="Ad" /><button class="icon" title="Sil">×</button></div>
      <div class="gmeta ${nFaces ? '' : 'empty'}"><span>${nFaces ? `${smart(nFaces * area)} mm² seçili` : 'Henüz yüzey seçilmedi'}</span>
        <button class="link">${g.id === state.activeId ? 'Seçimi bitir' : 'Yüzey seç'}</button></div>`;
    if (g.type === 'load') {
      const row = document.createElement('div');
      row.className = 'gload';
      row.innerHTML = `<span class="unit-in"><input type="number" min="0" step="any" value="${g.kg}" /><i>kg</i></span><select>${LOAD_DIRECTIONS.map(([v, l]) => `<option value="${v}"${v === g.direction ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
      row.querySelector('input').addEventListener('input', (e) => { g.kg = parseFloat(e.target.value) || 0; markStale(); paint(); });
      row.querySelector('select').addEventListener('change', (e) => { g.direction = e.target.value; markStale(); paint(); });
      el.append(row);
      const hint = document.createElement('div');
      hint.className = 'gmeta';
      hint.textContent = `≈ ${smart(g.kg * G)} N kuvvet`;
      el.append(hint);
    }
    el.querySelector('.ghead input').addEventListener('input', (e) => { g.name = e.target.value; });
    el.querySelector('.icon').addEventListener('click', () => {
      state.groups = state.groups.filter((x) => x !== g);
      if (state.activeId === g.id) setActive(null);
      markStale();
      renderGroups();
      paint();
    });
    el.querySelector('.link').addEventListener('click', () => setActive(state.activeId === g.id ? null : g.id));
    box.append(el);
  }
}

// ---------- Görünüm ----------
function initView() {
  viewer.onPick = onPick;
  viewer.onHover = onHover;
  viewer.onFrame = onFrame;
  $('viewSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) viewer.fit(b.dataset.view); });
  $('modeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b && !b.disabled) { if (b.dataset.mode === 'results') setActive(null); setMode(b.dataset.mode); }
  });
  $('fieldSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    state.field = b.dataset.field;
    segOn('fieldSeg', b);
    paint();
  });
  $('deform').addEventListener('input', (e) => { state.deform = +e.target.value; paint(); });
  $('animate').addEventListener('change', (e) => { state.animate = e.target.checked; paint(); });
  $('legendBar').style.background = gradientCSS();
  $('collapse').addEventListener('click', () => {
    const min = $('results').classList.toggle('min');
    $('collapse').textContent = min ? '+' : '–';
    $('collapse').title = min ? 'Kartı aç' : 'Kartı küçült';
  });
}

function setMode(mode) {
  if (mode === 'results' && !state.results) mode = 'setup';
  state.mode = mode;
  segOn('modeSeg', $('modeSeg').querySelector(`[data-mode=${mode}]`));
  $('results').hidden = mode !== 'results';
  $('stale').hidden = !(mode === 'results' && state.stale);
  paint();
}

function deformScale() {
  const r = state.results;
  if (!r || r.maxU <= 0) return 0;
  return ((0.08 * Math.max(...state.model.size)) / r.maxU) * (state.deform / 100);
}

const COLORS = { base: [0.7, 0.73, 0.77], fixed: [0.23, 0.51, 0.96], load: [0.98, 0.45, 0.09] };

function paint() {
  const $legend = $('legend');
  if (!state.model) { $legend.hidden = true; return; }
  const { surf, grid } = state.model;
  const nf = surf.faces.length;
  const col = new Float32Array(nf * 18);
  const put = (fi, rgb) => { for (let v = 0; v < 6; v++) col.set(rgb, (fi * 6 + v) * 3); };
  const r = state.results;

  if (state.mode === 'results' && r) {
    const m = r.material;
    if (state.field === 'disp') {
      surf.faces.forEach((f, fi) => {
        const TRI = [0, 1, 2, 0, 2, 3];
        for (let v = 0; v < 6; v++) col.set(colormap(r.dmag[f.nodes[TRI[v]]] / r.maxU), (fi * 6 + v) * 3);
      });
      setLegend('Yer değiştirme (mm)', '0', smart(r.maxU));
    } else if (state.field === 'sf') {
      surf.faces.forEach((f, fi) => put(fi, colormap((3 - m.yield / r.vm[f.e]) / 2)));
      setLegend('Güvenlik katsayısı', '3 ve üstü (güvenli)', '1 ve altı (akma)');
    } else {
      surf.faces.forEach((f, fi) => put(fi, colormap(r.vm[f.e] / r.vmMax)));
      setLegend('von Mises gerilmesi (MPa)', '0', smart(r.vmMax));
    }
    const s = deformScale();
    viewer.setDeformation(r.u, state.animate ? s * 0.5 : s);
    $('deformLbl').textContent = state.deform === 0 ? 'kapalı' : `×${num(s, s < 10 ? 1 : 0)}`;
    viewer.setArrows([]);
    updateMarker();
  } else {
    const owner = new Int32Array(nf).fill(-1);
    state.groups.forEach((g, gi) => { for (const fi of groupFaceIndices(surf, g)) owner[fi] = gi; });
    surf.faces.forEach((f, fi) => {
      const gi = owner[fi];
      if (gi < 0) return put(fi, COLORS.base);
      const g = state.groups[gi];
      const c = COLORS[g.type];
      const dim = state.activeId && state.activeId !== g.id;
      put(fi, dim ? c.map((x, i) => x * 0.55 + COLORS.base[i] * 0.45) : c);
    });
    viewer.setDeformation(null);
    viewer.setArrows(loadArrows());
    viewer.setMarker(null);
    $legend.hidden = true;
  }
  viewer.setColors(col);
}

function setLegend(title, lo, hi) {
  $('legend').hidden = false;
  $('legendTitle').textContent = title;
  $('legendLo').textContent = lo;
  $('legendHi').textContent = hi;
}

function loadArrows() {
  const { surf, size } = state.model;
  const len = Math.max(...size) * 0.2;
  const out = [];
  for (const g of state.groups) {
    if (g.type !== 'load' || g.kg <= 0) continue;
    const idx = groupFaceIndices(surf, g);
    if (!idx.length) continue;
    const c = [0, 0, 0], d = [0, 0, 0];
    for (const fi of idx) {
      const f = surf.faces[fi];
      const v = loadDir(g, f);
      for (let k = 0; k < 3; k++) { c[k] += f.center[k]; d[k] += v[k]; }
    }
    const dl = Math.hypot(...d) || 1;
    const dir = d.map((v) => v / dl);
    const center = c.map((v) => v / idx.length);
    out.push({ origin: center.map((v, k) => v - dir[k] * len), dir, length: len, color: 0xf97316 });
  }
  return out;
}

function updateMarker(scale = deformScale()) {
  const r = state.results;
  const { grid } = state.model;
  const [i, j, k] = grid.elems[r.eMax];
  const h = grid.h;
  const p = [(i + 0.5) * h, (j + 0.5) * h, (k + 0.5) * h];
  // Elemanın düğümlerinin ortalama yer değiştirmesi
  const disp = [0, 0, 0];
  for (let a = 0; a < 8; a++) for (let c = 0; c < 3; c++) disp[c] += r.u[grid.dofs[r.eMax * 24 + a * 3 + c]] / 8;
  viewer.setMarker(p.map((v, c) => v + scale * disp[c]), `<span>En yüksek: ${smart(r.vmMax)} MPa</span>`);
}

function onFrame(t) {
  if (state.mode !== 'results' || !state.results || !state.animate) return;
  const s = deformScale() * (0.5 - 0.5 * Math.cos(t / 450));
  viewer.setDeformation(state.results.u, s);
  updateMarker(s);
}

function onHover(hit, e) {
  const tip = $('tooltip');
  if (!hit || !state.model || state.mode !== 'results' || !state.results) { tip.hidden = true; return; }
  const r = state.results;
  const f = state.model.surf.faces[hit.face];
  const vm = r.vm[f.e];
  const d = f.nodes.reduce((s, n) => s + r.dmag[n], 0) / 4;
  const rect = $('viewport').getBoundingClientRect();
  tip.innerHTML = `Gerilme <b>${smart(vm)} MPa</b> · Güvenlik <b>${num(r.material.yield / vm, 1)}</b> · Esneme <b>${smart(d)} mm</b>`;
  tip.style.left = `${e.clientX - rect.left + 14}px`;
  tip.style.top = `${e.clientY - rect.top + 14}px`;
  tip.hidden = false;
}

// ---------- 4. Çözüm ----------
function initSolve() {
  $('solve').addEventListener('click', () => (state.worker ? cancelSolve() : runSolve()));
  $('report').addEventListener('click', openReport);
  $('png').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = viewer.snapshot();
    a.download = `${fileStem()}-sonuc.png`;
    a.click();
  });
}

function updateSolveState() {
  $('solve').disabled = !state.model;
}

function markStale() {
  if (state.results && !state.stale) {
    state.stale = true;
    $('stale').hidden = state.mode !== 'results';
  }
}

function clearResults() {
  state.results = null;
  state.stale = false;
  $('modeSeg').querySelector('[data-mode=results]').disabled = true;
  $('tooltip').hidden = true;
  setMode('setup');
}

function runSolve() {
  if (!state.model) return;
  const { grid, surf } = state.model;
  const m = material();
  if ([m.E, m.nu, m.yield].some((v) => !(v > 0)) || m.nu >= 0.5) return toast('Malzeme değerlerini kontrol edin (Poisson oranı 0 ile 0,5 arasında olmalı).');
  const fixedCount = state.groups.filter((g) => g.type === 'fixed').reduce((s, g) => s + groupFaceIndices(surf, g).length, 0);
  if (!fixedCount) return toast('Parçanın tutulduğu en az bir yüzey seçin (Sabit yüzey ekle).');
  const bc = assemble(grid, surf, state.groups, { gravity: state.gravity, density: m.density });
  if (bc.totalN + bc.weightN <= 0) return toast('En az bir yük ekleyin ya da kendi ağırlığını açın.');
  setActive(null);

  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  state.worker = worker;
  $('solve').textContent = 'Durdur';
  $('solve').classList.remove('primary');
  $('progress').hidden = false;
  setProgress(0, 'Hazırlanıyor…');
  const started = performance.now();

  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') {
      const p = Math.min(1, Math.max(0, Math.log(data.rel) / Math.log(TOL)));
      setProgress(p, `Çözülüyor · %${Math.round(p * 100)} · ${num((performance.now() - started) / 1000, 1)} sn`);
    } else if (data.type === 'done') {
      finishSolve();
      if (!data.converged) return toast('Çözüm yakınsamadı. Parça yeterince sabitlenmemiş olabilir (ör. yalnızca bir çizgi boyunca tutuluyor).', 6000);
      showResults(data, bc, m);
    } else if (data.type === 'error') {
      finishSolve();
      toast(`Hata: ${data.message}`, 6000);
    }
  };
  worker.onerror = (e) => { finishSolve(); toast(`Hata: ${e.message}`, 6000); };
  worker.postMessage({
    nx: grid.nx, ny: grid.ny, nz: grid.nz, h: grid.h, solid: grid.solid.slice(),
    E: m.E, nu: m.nu, fixed: bc.fixed, forces: bc.forces, tol: TOL,
  });
}

function setProgress(p, text) {
  $('progBar').style.width = `${p * 100}%`;
  $('progText').textContent = text;
}

function cancelSolve() {
  finishSolve();
  toast('Analiz durduruldu.');
}

function finishSolve() {
  state.worker?.terminate();
  state.worker = null;
  $('solve').textContent = 'Analiz et';
  $('solve').classList.add('primary');
  $('progress').hidden = true;
}

function showResults(data, bc, m) {
  const { grid, size } = state.model;
  const { u, vonMises: vm } = data;
  const nEl = grid.elems.length;
  const touchesBC = (e) => { for (let a = 0; a < 8; a++) if (bc.bcNode[grid.dofs[e * 24 + a * 3] / 3]) return true; return false; };

  let vmMax = 0, eMax = 0, vmInner = 0;
  for (let e = 0; e < nEl; e++) {
    if (vm[e] > vmMax) { vmMax = vm[e]; eMax = e; }
    if (vm[e] > vmInner && !touchesBC(e)) vmInner = vm[e];
  }
  const dmag = new Float32Array(grid.nNodes);
  let maxU = 0;
  for (let n = 0; n < grid.nNodes; n++) {
    const d = Math.hypot(u[n * 3], u[n * 3 + 1], u[n * 3 + 2]);
    dmag[n] = d;
    if (d > maxU) maxU = d;
  }
  const sf = m.yield / vmMax;
  const sfInner = vmInner > 0 ? m.yield / vmInner : Infinity;
  const hotAtBC = touchesBC(eMax);
  const grams = nEl * grid.h ** 3 * m.density * 1e-3;

  state.results = { u, vm, dmag, vmMax, eMax, maxU, sf, sfInner, hotAtBC, material: { ...m }, bc, grams, iterations: data.iterations, ms: data.ms };
  state.stale = false;

  // Karar
  const level = sf >= 2 ? 'ok' : sf >= 1 ? 'warn' : 'bad';
  const head = { ok: ['✓', 'Rahatça taşır'], warn: ['!', 'Sınırda'], bad: ['✕', 'Dayanmaz'] }[level];
  const sub = level === 'bad'
    ? `Gerilme malzemenin dayanımını ${num(1 / sf, 1)} kat aşıyor. Parça kalıcı olarak eğilir ya da kırılır.`
    : level === 'warn'
      ? `Güvenlik katsayısı ${num(sf, 2)}. Malzeme akmaya yakın; darbe ya da ek yükte hasar görebilir.`
      : `Güvenlik katsayısı ${num(sf, 1)}. Malzeme kapasitesinin yaklaşık %${num(100 / sf, 0)} kadarı kullanılıyor.`;
  const v = $('verdict');
  v.className = `verdict ${level}`;
  v.innerHTML = `<div class="vi">${head[0]}</div><div><b>${head[1]}</b><span>${sub}</span></div>`;

  $('kpis').innerHTML = [
    ['En yüksek gerilme', `${smart(vmMax)} MPa`],
    ['Güvenlik katsayısı', num(sf, sf < 10 ? 2 : 0)],
    ['En büyük esneme', `${smart(maxU)} mm`],
    ['Parça kütlesi', mass(grams)],
  ].map(([k, val]) => `<div><dt>${k}</dt><dd>${val}</dd></div>`).join('');

  // Kapasite
  const loads = state.groups.filter((g) => g.type === 'load' && g.kg > 0 && groupFaceIndices(state.model.surf, g).length);
  let cap = '';
  if (loads.length === 1 && !state.gravity) cap = `Kalıcı şekil değişimi, yük yaklaşık <b>${num(loads[0].kg * sf, 1)} kg</b> olduğunda başlar.`;
  else if (sf > 0) cap = `Kalıcı şekil değişimi, tüm yükler birlikte yaklaşık <b>${num(sf, 1)} kat</b> artırıldığında başlar.`;
  $('capacity').innerHTML = cap;

  // Uyarılar
  const warn = [];
  if (hotAtBC && sfInner > sf * 1.25)
    warn.push(`En yüksek gerilme bir sabitleme ya da yük kenarında çıktı. Bu nokta modelleme gereği abartılı olabilir. Bu kenarlar hariç güvenlik katsayısı ${num(sfInner, 1)}.`);
  if (maxU > 0.03 * Math.min(...size.filter((x) => x > 0)) && maxU > 0.02 * Math.max(...size))
    warn.push('Esneme parça boyutuna göre büyük. Bu analiz küçük şekil değişimi varsayar; gerçek davranış farklı olabilir.');
  if (state.model.thinRatio !== undefined && state.model.thinRatio < 1.6)
    warn.push('Parçanın ince kısımları çok az voksele düşüyor. Daha güvenilir sonuç için çözünürlüğü artırın.');
  if (m.note) warn.push(m.note);
  $('warnings').innerHTML = warn.map((w) => `<li>${esc(w)}</li>`).join('');

  const activeDofs = 3 * grid.active.reduce((a, b) => a + b, 0);
  $('meta').textContent = `${nEl.toLocaleString('tr-TR')} voksel · ${activeDofs.toLocaleString('tr-TR')} bilinmeyen · ${data.iterations} iterasyon · ${num(data.ms / 1000, 1)} sn`;
  $('modeSeg').querySelector('[data-mode=results]').disabled = false;
  setMode('results');
}

// ---------- Rapor ----------
function fileStem() {
  const base = state.source === 'stl' && state.stl ? state.stl.name.replace(/\.stl$/i, '') : TEMPLATES[state.tplKey].name;
  return base.toLowerCase().replace(/[^a-z0-9çğıöşü]+/gi, '-').replace(/^-|-$/g, '') || 'parca';
}

function openReport() {
  const r = state.results;
  if (!r) return;
  const img = viewer.snapshot();
  const { grid, size, surf } = state.model;
  const m = r.material;
  const partName = state.source === 'stl' ? state.stl.name : TEMPLATES[state.tplKey].name;
  const paramRows = state.source === 'template'
    ? TEMPLATES[state.tplKey].params.map((p) => `<tr><td>${esc(p.label)}</td><td>${num(state.params[p.key], 1)} mm</td></tr>`).join('')
    : '';
  const groupRows = state.groups.map((g) => {
    const a = groupFaceIndices(surf, g).length * surf.area;
    const what = g.type === 'fixed' ? 'Sabit' : `${num(g.kg, 1)} kg (${num(g.kg * G, 1)} N), ${LOAD_DIRECTIONS.find(([v]) => v === g.direction)[1].toLowerCase()}`;
    return `<tr><td>${esc(g.name)}</td><td>${what}</td><td>${smart(a)} mm²</td></tr>`;
  }).join('');
  const verdict = $('verdict').querySelector('b').textContent;
  const warnings = [...$('warnings').querySelectorAll('li')].map((li) => `<li>${esc(li.textContent)}</li>`).join('');
  const date = new Date().toLocaleString('tr-TR');

  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Analiz raporu · ${esc(partName)}</title>
<style>
body{font:14px/1.5 system-ui,sans-serif;color:#17202b;max-width:820px;margin:32px auto;padding:0 24px}
h1{font-size:22px;margin:0}h2{font-size:15px;margin:26px 0 8px;border-bottom:1px solid #e1e6ec;padding-bottom:4px}
.sub{color:#5d6978;margin:4px 0 18px}table{border-collapse:collapse;width:100%}td,th{padding:5px 8px;border-bottom:1px solid #eef1f4;text-align:left}
td:last-child{text-align:right}.v{font-size:18px;font-weight:700;padding:10px 14px;border-radius:8px;background:${r.sf >= 2 ? '#ecfdf3' : r.sf >= 1 ? '#fff7e6' : '#fdecec'}}
img{width:100%;border:1px solid #e1e6ec;border-radius:8px;background:#f4f6f8}.note{color:#5d6978;font-size:12px}
.print{position:fixed;top:16px;right:16px;padding:8px 14px;border-radius:8px;border:0;background:#2f6fed;color:#fff;font:600 14px system-ui;cursor:pointer}
@media print{.print{display:none}body{margin:0}}
</style></head><body>
<button class="print" onclick="print()">Yazdır / PDF</button>
<h1>Analiz raporu: ${esc(partName)}</h1>
<p class="sub">${date} · Dayanır mı? · doğrusal statik sonlu elemanlar analizi</p>
<div class="v">${esc(verdict)}: güvenlik katsayısı ${num(r.sf, 2)}</div>
<h2>Sonuçlar</h2><table>
<tr><td>En yüksek von Mises gerilmesi</td><td>${smart(r.vmMax)} MPa</td></tr>
<tr><td>Güvenlik katsayısı (akmaya göre)</td><td>${num(r.sf, 2)}</td></tr>
${r.hotAtBC && r.sfInner > r.sf * 1.25 ? `<tr><td>Güvenlik katsayısı (sabitleme/yük kenarları hariç)</td><td>${num(r.sfInner, 2)}</td></tr>` : ''}
<tr><td>En büyük yer değiştirme</td><td>${smart(r.maxU)} mm</td></tr>
<tr><td>Parça kütlesi</td><td>${mass(r.grams)}</td></tr></table>
<h2>Görünüm</h2><img src="${img}" alt="Sonuç görüntüsü">
<h2>Parça</h2><table>
<tr><td>Kaynak</td><td>${esc(partName)}</td></tr>
<tr><td>Dış ölçüler</td><td>${state.model.realSize.map((v) => num(v, 1)).join(' × ')} mm</td></tr>${paramRows}
<tr><td>Ağ</td><td>${grid.elems.length.toLocaleString('tr-TR')} voksel, kenar ${smart(grid.h)} mm</td></tr></table>
<h2>Malzeme</h2><table>
<tr><td>Malzeme</td><td>${esc(m.name)}</td></tr><tr><td>Elastisite modülü</td><td>${num(m.E, 0)} MPa</td></tr>
<tr><td>Poisson oranı</td><td>${num(m.nu, 2)}</td></tr><tr><td>Akma dayanımı</td><td>${num(m.yield, 0)} MPa</td></tr>
<tr><td>Yoğunluk</td><td>${num(m.density, 2)} g/cm³</td></tr></table>
<h2>Sabitleme ve yükler</h2><table><tr><th>Ad</th><th>Tür</th><th style="text-align:right">Alan</th></tr>${groupRows}
${state.gravity ? `<tr><td>Kendi ağırlığı</td><td>${num(r.bc.weightN, 2)} N, aşağı</td><td></td></tr>` : ''}</table>
${warnings ? `<h2>Uyarılar</h2><ul>${warnings}</ul>` : ''}
<h2>Varsayımlar</h2><ul class="note">
<li>Doğrusal elastik, izotropik malzeme; küçük şekil değiştirme. Temas, plastik akma, burkulma ve yorulma hesaba katılmaz.</li>
<li>Parça eşit boyutlu küplerle (voksel) temsil edilir. Eğri yüzeyler basamaklı olur; bu bölgelerdeki yerel gerilmeler yaklaşıktır.</li>
<li>Sabit yüzeyler her yönde tamamen tutulur; yükler seçili alana eşit dağıtılır.</li>
<li>Bu rapor ön tasarım amaçlıdır. İnsan güvenliğini ilgilendiren parçalarda yetkin bir mühendisin onayı gerekir.</li></ul>
</body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileStem()}-rapor.html`;
    a.click();
  }
}

// ---------- Başlat ----------
initMaterial();
initPart();
initGroups();
initView();
initSolve();
setTemplate(state.tplKey);
