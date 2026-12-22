# Parts made by others (used by brain3d.js)

Kept here so the page never loads anything from elsewhere. `test/demo/build-vendor.mjs` makes both files again; `test/demo/vendor-entry.js` lists what is taken.

| File | What | From | Licence |
|---|---|---|---|
| `three-force.min.js` | three.js 0.188.0 with OrbitControls, EffectComposer, RenderPass, UnrealBloomPass | npm `three` | MIT, `licences/three.txt` |
| same file | d3-force-3d 3.0.9 with d3-octree, d3-binarytree, d3-quadtree, d3-dispatch, d3-timer | npm | MIT and ISC, `licences/d3-*.txt` |
| `brain.bin` | The big brain: the fsaverage5 pial surface and its fold depth (20,484 points) | FreeSurfer, as shipped by nilearn (`nilearn/datasets/data/fsaverage5`) | FreeSurfer Software License, `licences/freesurfer.txt`; nilearn BSD-3, `licences/nilearn.txt` |

`brain.bin` is a **modified version**, not the original: other units and axes, whole numbers, and a small brain (cerebellum) and stem that `build-vendor.mjs` generates. FreeSurfer's data is meant for research, not for medical use.

Layout of `brain.bin` (little endian): number of points, number of corner indexes (uint32 each); x y z per point (int16, 16000 = 85 mm; x to the person's left, y up, z front); the triangles (uint16); filled up to 4 bytes; one byte per point (low 6 bits: 0 deep in a groove to 63 on top of a fold; high 2 bits: 0 left, 1 right, 2 cerebellum, 3 stem).
