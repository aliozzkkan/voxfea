// Çözümü arayüzü kilitlemeden arka planda yapar.
import { VoxelGrid, hexElement, solveMG, elementStresses } from './solver.js';

self.onmessage = ({ data }) => {
  const { nx, ny, nz, h, solid, E, nu, fixed, forces, tol } = data;
  try {
    const grid = new VoxelGrid(nx, ny, nz, h, solid);
    const { KE, R } = hexElement(nu, { incompatible: true });
    const t0 = performance.now();
    const res = solveMG(grid, {
      E, nu, fixed, forces, KE, tol, maxIter: 1000,
      onProgress: (it, rel) => self.postMessage({ type: 'progress', it, rel }),
    });
    const { vonMises } = elementStresses(grid, res.u, E, nu, R);
    const converged = Number.isFinite(res.residual) && res.residual <= tol;
    self.postMessage(
      { type: 'done', u: res.u, vonMises, iterations: res.iterations, residual: res.residual, converged, ms: performance.now() - t0 },
      [res.u.buffer, vonMises.buffer],
    );
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.message ?? err) });
  }
};
