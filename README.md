# Brickme

A Three.js construction sandbox in TypeScript. Your first build opens in empty space. Place a brick anywhere, orbit underneath to add more, and keep finished sections on the shelf until you want to join them.

## Run locally

Use Node 24 or newer with npm. The tests and statistics script run TypeScript directly in Node.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite in a WebGL 2 browser. Run `npm run build` to type-check and create the static site in `dist/`.

## Build in any order

- Drag from the parts library or choose a part and tap anywhere in the workspace. Open **Parts** on a phone. Drag empty space to orbit, even with a part in hand. View a piece from below to attach to its underside. Orbit back above it to build on top.
- The outlined grid follows the lowest part and grows or shrinks with the model. Each dot marks a stud center. You can place pieces beyond the visible edge. Press **G** or click **Grid** to hide or show the guide. For a movable base, look under **Plates** or search for “baseplate” to find the 8 × 8, 16 × 16 and 24 × 24 plates.
- Rotate with **R**. Toggle **Repeat** or hold **Shift** while placing copies. A red preview means the parts overlap or there is no stud to connect them. Drag a placed brick to move it. Invalid moves leave it in place.
- Use **D** to duplicate, **Delete** to remove, **B** to paint, **I** to sample a color and **Esc** to cancel. Choose a swatch to recolor a selection.
- Right-drag to orbit over the model. Use the hand tool, middle-drag or two fingers to pan. Shift-drag also pans outside multi-select when your hands are empty. Scroll or pinch to zoom. Press **F** to frame the whole build.

## Make a custom part

Open **Parts → Custom size** and choose **Brick**, **Plate** or **Tile**. Enter whole numbers from 1 to 64 for each dimension. Width and length are in studs. Height is in plates, so a height of 3 makes a standard brick. Bricks and plates have studs on top. Tiles are smooth.

Check the preview in your current color, choose **Use brick**, **Use plate** or **Use tile**, then tap to place. Custom sizes appear first in their category with a ruler icon while the build or its shelf contains them. Search by dimensions such as `7x3x5` to reuse one. Saved builds and exported JSON files include their custom sizes.

## Select visible pieces

Press **M** or choose **Select multiple**. Tap individual pieces or drag a box from empty space or an unselected piece. The box selects pieces with any visible surface inside it. Fully hidden pieces stay unselected. An existing group acts as one object when any member is visible inside the box.

A new box replaces the selection. Hold **Shift** while dragging to add pieces or **Ctrl/Cmd** to remove them. Press **Esc** to cancel a box. Drag a selected piece to move the selection. Right-drag to orbit while staying in multi-select.

## Build a train in sections

1. Build the engine. Double-click or double-tap a brick to select the connected pieces. You can also press **M** and tap individual bricks, Shift-click, or use **Ctrl/Cmd + A** for everything.
2. Choose **Group** or press **Ctrl/Cmd + G**. Picking any member now selects the whole group. Drag, turn, paint, duplicate or delete the group as one unit. **Ungroup** or **Ctrl/Cmd + Shift + G** releases the bricks.
3. Choose **Set aside**, enter “Engine” and confirm. You can also choose **Shelf → Set all aside** to clear the workspace. A section can contain just one brick. Repeat for the cab.
4. Build the track. Open **Shelf**, choose the engine and tap to place it. Repeat with the cab. The shelf keeps a section until placement succeeds, so you can cancel and try again. Each multi-brick section returns as a group. Select several sections and group them to make one larger group. Ungrouping that larger group releases all its pieces.
5. Undo or redo any edit, including moves to and from the shelf. The current build and its shelf save in this browser. Export a JSON file to keep a separate copy before starting a new build. PNG captures the current view with a transparent background and omits the guide, selection and shelf.

Earlier JSON files and browser saves retain their bricks, colors and positions. The old fixed board dimensions and ground color are ignored. If you want a physical base, orbit underneath and add a plate.

## How the builder works

1. **Define parts once.** The library in [model.ts](src/model.ts) offers 95 standard designs in 21 colors with no inventory counter. The six groups are Bricks, Plates, Tiles, Slopes, Round and Modified. Retired pieces such as windows, grille slopes, grille bricks and channel bricks still load from files. Each instance stores a design key, integer x/z coordinates, a plate level, a quarter-turn rotation, a color, an id and an optional group number. Custom keys include all three dimensions.
2. **Snap in model space.** A stud pitch is one unit and a plate is 0.4 units high. [picking.ts](src/picking.ts) traverses occupied cells in the direction of the camera ray. A miss uses the guide level. The sparse grid accepts signed coordinates so a section can extend beneath the starting piece. The editor checks collisions and stud contact for single pieces and rigid groups.
3. **Check individual studs.** A local grid distinguishes studs, smooth areas and openings on modified parts. An open frame can surround other pieces. Turning the frame also turns its grid. [selection.ts](src/selection.ts) preserves relative positions when moving or turning a group.
4. **Cache the geometry.** [geometry.ts](src/geometry.ts) merges a beveled body and stud profiles into a single indexed geometry per design. Colors are per instance. Covered plates reuse tile geometry where available. Other covered designs share a studless variant. The renderer skips fully enclosed solid bricks. Lifting pieces exposes the bricks and studs below.
5. **Render on change.** [scene.ts](src/scene.ts) uses [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) to draw copies of each visible shape together. One WebGL context serves both the workspace and the cached thumbnails. The parts drawer on phones loads thumbnails when opened. Camera and edit events request frames. The shadow map refreshes on model changes. Coarse pointers use a lower shadow resolution and capped drawing-buffer density.
6. **Draw the grid.** [workplane.ts](src/workplane.ts) fits a flat rectangle around the active pieces and expands it to include placement previews. The shader draws the lines and dots on a single quad. Shelf thumbnails use the same geometry and WebGL context as the parts library.
7. **Select visible surfaces.** When a box drag ends, [boxSelection.ts](src/boxSelection.ts) renders the rectangle offscreen with a unique color per brick. Depth testing keeps only the closest surface at each pixel. The guide, previews and selection outlines are excluded.

## Measurements and tests

`npm run stats` counts indexed triangles and occupied instance batches. These are geometry counts for a fully visible main pass, excluding the guide, the extra shadow-map pass and any selection preview. They are independent of the phone's GPU.

| Model | Pieces | Catalog designs | Brick batches | Enclosed pieces skipped | Brick triangles |
| --- | ---: | ---: | ---: | ---: | ---: |
| Eight layers of 1 × 1 bricks | 4,608 | 1 | 2 | 2,904 | 247,392 |

The bottom layer stays visible when viewed from below. These counts describe geometry. Frame rates depend on the device, shadows and screen resolution.

```sh
npm test
npx playwright install chromium
npm run test:browser
```

The browser tests use an isolated local Vite server and desktop and emulated touch viewports. To use an installed Chrome browser, set the environment variable `TEST_CHANNEL` to `chrome`.

## What to test and extend next

- Profile orbiting, continuous dragging and placing on a physical mid-range Android phone and an iPhone. Compare a small assembly with the dense stress case. Measure frame times, input latency, memory and shadow cost before setting device budgets.
- Changes to the active pieces rebuild the occupied grid and update instance groups. For much larger builds, update only touched columns and neighboring batches.
- Curves and slopes use conservative full-height grid cells. The editor allows removing a support and leaves the pieces above it in place. There is no gravity simulation, clutch strength, side attachment or articulated assembly.
