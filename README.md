# Brickme

A Three.js construction sandbox in TypeScript. Take apart the 284-piece **Sunny Cottage** example or open **Sunny Cottage → New build** to start on a blank 24 × 24, 48 × 48 or 96 × 96 baseplate.

## Run locally

Use Node 24 or newer with npm. The tests and statistics script run TypeScript directly in Node.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite in a WebGL 2 browser. Run `npm run build` to type-check and create the static site in `dist/`.

## Resize or recolor the baseplate

1. Click the grid next to the brick count, press **G**, or choose **Baseplate size & color** in the project menu. The camera switches to an overhead view.
2. Drag any edge or corner with a finger or mouse. The opposite side stays put. Width and depth snap to whole studs from 8 to 96. You can also tab to a handle and use the arrow keys. The dimensions update as you drag. Release near the edge of the screen to fit the board before dragging again.
3. To recolor the board, open **Ground color** using the swatch beside the dimensions. Choose one of 21 colors or **Default green**. The preview affects only the board and its studs. You can skip resizing if you only want a new color.
4. Choose **Apply** to keep both changes as one undo step. **Cancel** or **Esc** after closing the palette restores the previous board and view.

The handles stop at the outermost bricks. Square presets center the new baseplate on the preview where possible and shift it as needed to fit your build. Presets smaller than the build are disabled. Your board dimensions and color are saved with the project and the JSON export.

## Build a model

- Drag a part onto the board. On touch screens, open **Parts**, tap a part and tap a stud. Pinch to zoom in for smaller pieces.
- Rotate a piece in hand with **R**. Toggle **Repeat** or hold **Shift** while placing to keep another copy ready. A red preview means the piece cannot snap there.
- Drag an existing piece to move it. An invalid move leaves it in its original position. Select a piece and choose a swatch to change its color.
- Choose **Select multiple** or press **M**, then tap bricks to add or remove them from the selection. Shift-click also works. Drag a selected brick to move the group. Rotate, copy, paint and delete work on the entire selection.
- Press **D** for a copy, **Delete** to remove, **B** to paint several pieces, **I** to sample a color, and **Esc** to return to selection.
- Drag empty space to orbit. Right-drag orbits even over the model. Use the hand tool, Shift-drag, or two fingers to pan. Scroll or pinch to zoom. Press **F** to reset.
- Use the project menu to rename a build, start fresh, open a file or load the example. Current edits save in local storage for this browser and origin. Only the latest build persists. Export JSON before switching builds to keep a durable separate copy. PNG captures the camera view with a transparent background.

## How the builder works

1. **Define parts once.** The library in [model.ts](src/model.ts) offers 92 designs in 21 colors with no inventory counter. The six groups are Bricks, Plates, Tiles, Slopes, Round and Modified. Retired pieces such as cottage windows, grille slopes, grille bricks and channel bricks still load from files. Each instance stores a design key, integer x/z coordinates, a plate level, a quarter-turn rotation, a color and an id.
2. **Snap in model space.** A stud pitch is one unit and a plate is 0.4 units high. Three plates align with a full brick. [picking.ts](src/picking.ts) walks the occupied grid along the camera ray, tries the top of the hit piece or the space beside its wall, and rounds the new footprint to studs. The grid rejects overlaps, out-of-bounds pieces and placements without a stud connection. One stud can support an overhang.
3. **Check individual studs.** A local grid distinguishes studs, smooth areas and openings on modified parts. An open frame can surround other pieces. Turning the frame also turns its grid. [selection.ts](src/selection.ts) preserves relative positions when moving or turning a group.
4. **Cache the geometry.** [geometry.ts](src/geometry.ts) merges a beveled body and stud profiles into a single indexed geometry per design. Colors are per instance. Covered plates reuse tile geometry where available. Other covered designs share a studless variant. The renderer skips fully enclosed solid bricks. Lifting pieces exposes the bricks and studs below.
5. **Render on change.** [scene.ts](src/scene.ts) uses [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) to draw copies of each visible shape together. One WebGL context serves both the workspace and the cached thumbnails. The parts drawer on phones loads thumbnails when opened. Camera and edit events request frames. The shadow map refreshes on model changes. Coarse pointers use a lower shadow resolution and capped drawing-buffer density.
6. **Scale the board.** The renderer draws visible 8 × 8 patches of 3D studs up close. At a distance and during resizing, a shader draws the stud pattern on the baseplate. Dragging updates a preview without rebuilding the grid. Applying the resize translates the entire build into the new board coordinates once.

## Measurements and tests

`npm run stats` counts indexed triangles and occupied instance batches. These are geometry counts for a fully visible main pass, excluding the extra shadow-map pass and any selection preview. They are independent of the phone's GPU.

| Model | Pieces | Catalog designs | Brick batches | Enclosed pieces skipped | Triangles including base and shadow quad |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sunny Cottage | 284 | 25 | 34 | 0 | 143,076 |
| Eight layers of 1 × 1 bricks | 4,608 | 1 | 2 | 3,388 | 242,462 |

The table includes a 24 × 24 baseplate with 3D studs. The 96 × 96 baseplate alone would cost 755,820 triangles with every stud drawn in 3D. The overview draws the same 9,216 stud positions on a 108-triangle plate. These measurements describe geometry, and actual frame rates depend on the device, shadows and screen resolution.

```sh
npm test
npx playwright install chromium
npm run test:browser
```

The browser tests use an isolated local Vite server and desktop and emulated touch viewports. To use an installed Chrome browser, set the environment variable `TEST_CHANNEL` to `chrome`.

## What to test and extend next

- Profile orbiting, continuous dragging and placing on a physical mid-range Android phone and an iPhone. Compare a typical cottage with the dense stress case. Measure frame times, input latency, memory and shadow cost before setting device budgets.
- Changes to brick geometry or board dimensions rebuild the occupied grid and update instance groups. Ground color changes reuse the existing geometry. For much larger builds, update only touched columns and neighboring batches.
- Curves and slopes use conservative full-height grid cells. The editor allows removing a support and leaves the pieces above it in place. There is no gravity simulation, clutch strength, side attachment or articulated assembly.
