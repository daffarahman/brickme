# Brickme

A Three.js construction sandbox in TypeScript. Open **Sunny Cottage → New build** for a blank 24 × 24 baseplate, or take apart the 284-piece example. The example uses the same catalog and placement rules as the editor.

## Run locally

Use Node 24 or newer with npm. The tests and statistics script run TypeScript directly in Node.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite in a WebGL 2 browser. Run `npm run build` to type-check and create the static site in `dist/`.

## Build a model

- Drag a part onto the board. On touch screens, open **Parts**, tap a part and tap a stud. Pinch to zoom in for smaller pieces.
- Rotate a piece in hand with **R**. Hold **Shift** while placing to keep another copy ready. A red preview means the piece cannot snap there.
- Drag an existing piece to move it. An invalid move leaves it in its original position. Select a piece and choose a swatch to change its color.
- Press **D** for a copy, **Delete** to remove, **B** to paint several pieces, **I** to sample a color, and **Esc** to return to selection.
- Drag empty space to orbit. Right-drag orbits even over the model. Use the hand tool, Shift-drag, or two fingers to pan. Scroll or pinch to zoom. Press **F** to reset.
- Use the project menu to rename a build, start fresh, open a file or load the example. Current edits save in local storage for this browser and origin. Only the latest build persists. Export JSON before switching builds to keep a durable separate copy. PNG captures the camera view with a transparent background.

## How the builder works

1. **Define parts once.** The catalog in [model.ts](src/model.ts) includes footprint, height, shape and whether studs are present. It contains 62 designs in 21 colors with no inventory counter. The model stores a key, integral x/z coordinates, a plate level, a quarter-turn rotation, a color and an id for each instance.
2. **Snap in model space.** A stud pitch is one unit and a plate is 0.4 units high. Three plates align with a full brick. [picking.ts](src/picking.ts) walks the occupied grid along the camera ray, tries the top of the hit piece or the space beside its wall, and rounds the new footprint to studs. The grid rejects overlaps, out-of-bounds pieces and placements without a stud connection. One stud can support an overhang.
3. **Cache the geometry.** [geometry.ts](src/geometry.ts) merges a beveled body and stud profiles into a single indexed geometry per design. Colors are per instance. Covered plates reuse tile geometry and covered bricks use a shared studless version. Lifting a piece restores the visible studs below it.
4. **Batch and render on change.** [scene.ts](src/scene.ts) uses [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) to draw copies of each visible shape together. One WebGL context serves both the workspace and the thumbnail atlas. Camera and edit events request frames. The shadow map refreshes on model changes. Coarse pointers use a lower shadow resolution and capped drawing-buffer density.

## Measurements and tests

`npm run stats` counts indexed triangles and occupied instance batches. These are geometry counts for a fully visible main pass, excluding the extra shadow-map pass and any selection preview. They are independent of the phone's GPU.

| Model | Pieces | Catalog designs | Brick batches | Hidden studs skipped | Triangles including base and shadow quad |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sunny Cottage | 284 | 25 | 34 | 772 | 143,076 |
| Eight layers of 1 × 1 bricks | 4,608 | 1 | 2 | 4,032 | 608,366 |

The initial cottage used 281,084 triangles and 25 brick batches. Reducing stud tessellation and omitting covered studs reduced triangles by 49%. A design with both covered and exposed bricks can use two batches. Profile both triangle costs and draw calls before choosing other levels of detail.

```sh
npm test
npx playwright install chromium
npm run test:browser
```

The browser tests use an isolated local Vite server and desktop and emulated touch viewports. To use an installed Chrome browser, set the environment variable `TEST_CHANNEL` to `chrome`.

## What to test and extend next

- Profile orbiting, continuous dragging and placing on a physical mid-range Android phone and an iPhone. Compare a typical cottage with the dense stress case. Measure frame times, input latency, memory and shadow cost before setting device budgets.
- Edits currently rebuild the occupied grid and update instance groups for the model. For much larger builds, update only touched columns and neighboring batches, then split the board into chunks and cull enclosed parts.
- Parts currently use conservative rectangular collision volumes. The editor allows removing a support and leaves the pieces above it in place. There is no gravity simulation, clutch strength, side attachment or articulated assembly.
- For train noses and aircraft curves, add a custom mesh and per-cell stud/socket masks to the catalog. For wheels and hinges, add local connector frames with allowed rotations and store the connections as a graph. This lets the grid continue to serve ordinary bricks.
