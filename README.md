<div align="center">

# 🧊 VoxFEA

### Will this part hold? Find out in your browser.

Free, open-source finite element analysis for everyday parts.<br>
No installation, no account, no server. Your files never leave your computer.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![No build step](https://img.shields.io/badge/build-none%20required-brightgreen)
![Runs in browser](https://img.shields.io/badge/runs%20in-your%20browser-orange)
![Dependencies](https://img.shields.io/badge/solver%20dependencies-0-success)

### [▶ Try the live demo](https://aliozzkkan.github.io/voxfea/)

**English** · [Türkçe](README.tr.md)

<img src="docs/screenshot-results.jpg" alt="VoxFEA showing the stress map of a steel L-bracket with a safety factor of 3.7" width="100%">

</div>

---

## Why?

Professional simulation tools are powerful, expensive and hard to learn. But most people just have a simple question:

> *"I designed a shelf bracket. Will it carry 10 kg?"*
> *"I'm 3D printing a hook. Will it snap?"*

VoxFEA answers that question in a few clicks. Load a part, click where it is held and where the load goes, and get a clear verdict: **holds comfortably**, **borderline** or **will fail**. You also get the safety factor, a stress map and how many kilograms it can take before it bends permanently.

## ✨ Features

| | |
|---|---|
| 📐 **Ready-made shapes** | L-bracket (with inner fillet), cantilever beam, box tube, shelf board, plate with a hole. Every dimension can be edited. |
| 📦 **STL import** | Drag and drop any STL file (binary or ASCII). Units are selectable: mm, cm, m, inch. |
| 🖱️ **Click to set up** | Click a flat face to select all of it, or paint curved surfaces with a brush. Loads are entered in **kilograms**, in any direction. |
| 🧱 **Materials** | Steel, stainless steel, aluminium, PLA, PETG, ABS and wood, or enter your own values. |
| 🎨 **Clear results** | Stress, safety factor and deflection maps. Animated deformation, the hot spot is marked, and values show on hover. |
| ⚠️ **Honest warnings** | Flags stress spikes at supports, large deflections, coarse meshes and direction-dependent materials. |
| 🖨️ **Report** | One-click printable report (save as PDF) with every input, result, assumption and image. |
| ⚡ **Fast** | Multigrid solver in a Web Worker. Typical parts solve in under a second. |

<div align="center">
<img src="docs/screenshot-setup.jpg" alt="Setting up an imported STL rod: the fixed end is blue, the loaded area is orange with a load arrow" width="100%">
<br><sub>An imported STL rod: fixed end in blue, the brushed load area in orange.</sub>
</div>

## 🚀 Getting started

**Just want to try it?** Open the [live demo](https://aliozzkkan.github.io/voxfea/). Nothing to install.

To run it locally, there is no build step. Serve the folder with any static file server:

```bash
git clone https://github.com/aliozzkkan/voxfea.git
cd voxfea
npm start          # same as: python3 -m http.server 5317
```

Then open **http://localhost:5317**. You can also host the folder as-is on GitHub Pages or any static host.

> **Note:** The user interface is currently in Turkish. An English interface is on the roadmap.

## 🧭 How to use

1. **Part**: pick a ready-made shape and edit its dimensions, or drop in an STL file.
2. **Material**: choose from the list or enter your own values.
3. **Supports and loads**: add a *fixed face* (where the part is held) and a *load* (where the weight goes), then click the faces on the model.
4. **Analyze**: read the verdict, explore the maps and create a report.

## 🎯 Accuracy

Every result is compared with textbook solutions in the test suite (`npm test`).

| Case | VoxFEA | Analytical | Difference |
|---|---|---|---|
| Steel cantilever 100×10×10 mm, 100 N, tip deflection | 0.1901 mm | 0.1920 mm (Timoshenko) | −1.0 % |
| Same beam, bending stress at mid-span (voxel centre) | 21.94 MPa | 21.94 MPa | 0.0 % |
| Same beam, surface stress at mid-span | 29.53 MPa | 30.00 MPa | −1.6 % |
| Pine shelf 600×200×18 mm, 25 kg, clamped at both ends, max stress | 1.11 MPa | 1.13 MPa | −1.8 % |
| Same shelf, mid-span deflection | 0.142 mm | 0.142 mm | 0.0 % |
| Ø12 mm round steel rod (STL), 10 kg cantilever, deflection | 0.234 mm | 0.215 mm | +9 % ¹ |

¹ Curved surfaces become "staircases" made of cubes. A finer resolution reduces the difference.

## ⚡ Performance

Medium resolution, single thread, Node.js 24 on a laptop. Results of the two solvers are identical (to within 10⁻⁶ %).

| Part | Voxels | Simple solver (Jacobi-CG) | VoxFEA (multigrid) | Speed-up |
|---|---:|---:|---:|---:|
| L-bracket | 5,871 | 1.82 s · 600 it. | **0.44 s** · 31 it. | 4.1× |
| Shelf board | 9,900 | 2.44 s · 634 it. | **0.66 s** · 47 it. | 3.7× |
| Plate with hole | 6,252 | 0.82 s · 286 it. | **0.42 s** · 16 it. | 2.0× |
| Box tube (2 mm wall) | 33,600 | 34.5 s · 1,809 it. | **5.0 s** · 106 it. | 6.9× |

Run it yourself with `npm run bench` (or `RES=ince npm run bench` for the fine resolution).

## 🔬 How it works

<details>
<summary><b>Click to expand the technical details</b></summary>

1. **Voxelization** (`src/geometry.js`). The part is split into equal cubes. STL files are voxelized by casting vertical rays and counting crossings. The grid is centred on the part, the voxel size is snapped so that the thinnest wall is a whole number of voxels, and loose fragments are removed.
2. **Element** (`src/solver.js`). Each voxel is an 8-node hexahedron enriched with Wilson–Taylor *incompatible modes*. These remove the shear locking that makes plain hex elements far too stiff in bending. All voxels are identical, so the 24×24 stiffness matrix is computed only once.
3. **Solver** (`src/solver.js`, `src/worker.js`). No global matrix is ever assembled. The system is solved with a flexible conjugate gradient method, preconditioned by a geometric multigrid V-cycle:
   - The voxel grid is coarsened 2× per level. A coarse voxel's stiffness is scaled by the fraction of solid fine voxels inside it, so thin walls don't turn into thick ones.
   - Chebyshev smoothing is used, with the spectral bound estimated per level by power iteration. The coarsest level is solved exactly with a dense Cholesky factorization.
   - On the finest level, the matrix-vector product is node-based. The 8 voxels around a node can be filled or empty in 256 ways, and each pattern's 27-neighbour stencil is precomputed. This needs about 2.4× fewer operations than element-by-element products.
4. **Stress** (`src/solver.js`). von Mises stress is evaluated at the 8 corners of every voxel, including the incompatible-mode contribution, and the maximum is kept. Peak stresses are almost always on the surface, so centre values would be unsafe.
5. **Supports and loads** (`src/bc.js`). Fixed faces clamp all three directions. Loads are spread evenly over the selected area, and self-weight can be added.

</details>

## ⚠️ Limitations

- Linear elastic, isotropic material and small deformations. **Contact, plasticity, buckling and fatigue are not modelled.**
- Curved surfaces are approximated by cubes, so local stresses there are approximate.
- Fixed faces are perfectly rigid, which can create artificial stress peaks at their edges. VoxFEA warns about this and also reports the safety factor excluding those edges.
- Wood and 3D-printed parts are really direction-dependent but are treated as isotropic.

> **VoxFEA is a tool for early design and learning. For any part where people's safety depends on it, have the design checked by a qualified engineer.**

## 📁 Project structure

```
index.html          App shell
src/
  app.js            User interface and application state
  viewer.js         3D view (three.js): picking, colouring, deformation
  geometry.js       Templates, STL parsing, voxelization, face selection
  bc.js             Supports, loads and self-weight
  solver.js         Element, multigrid solver and stress recovery
  worker.js         Runs the solver off the main thread
  materials.js      Material library
test/
  beam.test.mjs     Validation against beam theory
  pipeline.test.mjs Geometry → loads → solve, end to end
  bench.mjs         Speed comparison
examples/           Sample STL file
```

## 🗺️ Roadmap

- [x] Multigrid solver
- [ ] English interface (i18n)
- [x] Live demo on GitHub Pages
- [ ] 3D-print mode: weaker between layers depending on print direction
- [ ] Local refinement and automatic convergence check
- [ ] Natural frequency (vibration) analysis
- [ ] Even faster solving with WebGPU or multiple cores
- [ ] Save and share projects with a link

## 🤝 Contributing

Issues and pull requests are welcome. Before opening a pull request, please run:

```bash
npm test
```

New features that change results should come with a test that compares them with a known analytical or reference solution.

## 📄 License

[MIT](LICENSE): free to use, modify and share, including for commercial purposes.
