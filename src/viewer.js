// 3B görüntüleyici: voksel yüzeyini çizer, tıklama ile yüz seçer, sonuçları renklendirir.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const TRI = [0, 1, 2, 0, 2, 3];

const VIEWS = {
  iso: [1.0, -1.5, 0.9],
  front: [0, -1, 0.0001],
  top: [0.0001, -0.002, 1],
  right: [1, 0, 0.0001],
};

export class Viewer {
  constructor(host) {
    this.host = host;
    this.canvas = host.querySelector('canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1e6);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7a8696, 1.7));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(1, -1.6, 2.4);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.45);
    fill.position.set(-2, 1.5, -1);
    this.scene.add(fill);

    this.overlays = new THREE.Group();
    this.scene.add(this.overlays);
    this.raycaster = new THREE.Raycaster();
    this.mesh = null;
    this.ghost = null;
    this.grid = null;
    this.onPick = null;
    this.onHover = null;
    this.onFrame = null;
    this.markerEl = host.querySelector('.marker');
    this.markerPos = null;
    this._hoverEvent = null;

    this._bindEvents();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    this.renderer.setAnimationLoop((t) => this._frame(t));
  }

  _bindEvents() {
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 5 && e.button === 0) {
        const hit = this.pickAt(e);
        if (hit) this.onPick?.(hit, e);
      }
      down = null;
    });
    this.canvas.addEventListener('pointermove', (e) => { this._hoverEvent = e; });
    this.canvas.addEventListener('pointerleave', () => { this._hoverEvent = null; this.onHover?.(null); });
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pickAt(e) {
    if (!this.mesh) return null;
    const r = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(p, this.camera);
    const hit = this.raycaster.intersectObject(this.mesh, false)[0];
    return hit ? { face: Math.floor(hit.faceIndex / 2), point: hit.point } : null;
  }

  /** Yüzey ağını kurar. Köşe sırası: yüz başına 6 köşe (2 üçgen). */
  setModel(grid, surf) {
    this.clear();
    this.grid = grid;
    this.surf = surf;
    const nf = surf.faces.length;
    const base = new Float32Array(nf * 18);
    const vnode = new Int32Array(nf * 6);
    surf.faces.forEach((f, fi) => {
      for (let t = 0; t < 6; t++) {
        const n = f.nodes[TRI[t]];
        vnode[fi * 6 + t] = n;
        const [x, y, z] = grid.nodePos(n);
        base[(fi * 6 + t) * 3] = x;
        base[(fi * 6 + t) * 3 + 1] = y;
        base[(fi * 6 + t) * 3 + 2] = z;
      }
    });
    this.base = base;
    this.vnode = vnode;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nf * 18).fill(0.7), 3));
    geo.computeBoundingSphere();
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide }),
    );
    this.scene.add(this.mesh);

    const ghostGeo = new THREE.BufferGeometry();
    ghostGeo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    this.ghost = new THREE.Mesh(ghostGeo, new THREE.MeshBasicMaterial({ color: 0x8a97a8, transparent: true, opacity: 0.13, depthWrite: false }));
    this.ghost.visible = false;
    this.scene.add(this.ghost);

    this.size = [grid.nx * grid.h, grid.ny * grid.h, grid.nz * grid.h];
    const span = Math.max(...this.size);
    const step = niceStep(span / 8);
    const extent = Math.ceil((span * 1.6) / step) * step;
    this.floor = new THREE.GridHelper(extent, Math.round(extent / step), 0x9aa5b4, 0x9aa5b4);
    this.floor.rotation.x = Math.PI / 2;
    this.floor.position.set(this.size[0] / 2, this.size[1] / 2, -span * 0.002);
    this.floor.material.transparent = true;
    this.floor.material.opacity = 0.22;
    this.scene.add(this.floor);
  }

  clear() {
    for (const o of [this.mesh, this.ghost, this.floor]) {
      if (!o) continue;
      this.scene.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
    this.mesh = this.ghost = this.floor = null;
    this.setArrows([]);
    this.setMarker(null);
  }

  /** u: düğüm yer değiştirmeleri (null = şekil değiştirmemiş), scale: büyütme */
  setDeformation(u, scale = 0) {
    if (!this.mesh) return;
    const attr = this.mesh.geometry.attributes.position;
    const pos = attr.array, { base, vnode } = this;
    if (!u || scale === 0) pos.set(base);
    else
      for (let v = 0; v < vnode.length; v++) {
        const n = vnode[v] * 3;
        pos[v * 3] = base[v * 3] + scale * u[n];
        pos[v * 3 + 1] = base[v * 3 + 1] + scale * u[n + 1];
        pos[v * 3 + 2] = base[v * 3 + 2] + scale * u[n + 2];
      }
    attr.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere();
    this.ghost.visible = !!u && scale !== 0;
  }

  setColors(arr) {
    if (!this.mesh) return;
    const attr = this.mesh.geometry.attributes.color;
    attr.array.set(arr);
    attr.needsUpdate = true;
  }

  /** list: [{ origin:[x,y,z], dir:[x,y,z], length, color }] */
  setArrows(list) {
    for (const c of [...this.overlays.children]) {
      this.overlays.remove(c);
      c.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    }
    for (const a of list) {
      const dir = new THREE.Vector3(...a.dir).normalize();
      const headLen = a.length * 0.3, r = a.length * 0.035;
      const mat = new THREE.MeshStandardMaterial({ color: a.color, roughness: 0.5 });
      const arrow = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.length - headLen, 16), mat);
      shaft.position.y = (a.length - headLen) / 2;
      const head = new THREE.Mesh(new THREE.ConeGeometry(r * 2.6, headLen, 20), mat.clone());
      head.position.y = a.length - headLen / 2;
      arrow.add(shaft, head);
      // Silindirler +Y boyunca; oku istenen yöne çevir
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      arrow.position.set(...a.origin);
      this.overlays.add(arrow);
    }
  }

  setMarker(pos, html = '') {
    this.markerPos = pos ? new THREE.Vector3(...pos) : null;
    if (!this.markerEl) return;
    this.markerEl.hidden = !pos;
    if (pos) this.markerEl.innerHTML = html;
  }

  fit(view = 'iso') {
    if (!this.size) return;
    const [X, Y, Z] = this.size;
    const center = new THREE.Vector3(X / 2, Y / 2, Z / 2);
    const r = 0.5 * Math.hypot(X, Y, Z);
    const fov = (this.camera.fov * Math.PI) / 180;
    const dist = (r / Math.sin(fov / 2)) * 1.05 / Math.min(1, this.camera.aspect);
    const d = new THREE.Vector3(...VIEWS[view]).normalize();
    this.camera.position.copy(center).addScaledVector(d, dist);
    this.camera.near = dist / 100;
    this.camera.far = dist * 100;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.controls.update();
  }

  snapshot() {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL('image/png');
  }

  _frame(t) {
    this.controls.update();
    this.onFrame?.(t);
    if (this._hoverEvent && this.onHover) {
      const e = this._hoverEvent;
      this._hoverEvent = null;
      this.onHover(this.pickAt(e), e);
    }
    this.renderer.render(this.scene, this.camera);
    if (this.markerPos && this.markerEl) {
      const p = this.markerPos.clone().project(this.camera);
      const x = ((p.x + 1) / 2) * this.host.clientWidth, y = ((1 - p.y) / 2) * this.host.clientHeight;
      this.markerEl.style.transform = `translate(${x}px, ${y}px)`;
      this.markerEl.style.visibility = p.z < 1 ? 'visible' : 'hidden';
    }
  }
}

function niceStep(x) {
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}
