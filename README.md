# OKlch Color Shift Palette Generator

An interactive, browser-based color palette studio specifically designed to create complex palettes with expressive **hue and chroma shifts**. Built around the **OKlch** and **OKlab** perceptual color spaces, it lets you sculpt smooth, perceptually uniform color ramps using 2D cross-section Bezier editors, inspect sRGB gamut boundaries, view palettes in an interactive 3D cylindrical space, manage multiple palette rows side by side, and export directly to **Adobe Swatch Exchange** (`.ase`), **PNG swatch cards**, **Infinite Painter** (`.clrs`), **CSS Custom Properties** (`.css`), or **JSON**.

> **Live Demo:** [Demo](https://retan.github.io/oklch-color-shift-palette-generator/)

## Features

- **Perceptual Color Engine (OKlch + OKlab):**
  - Edit the Start, Middle, and End Stops precisely using **Lightness ($L$)**, **Chroma ($C$)**, and **Hue ($H$)** sliders, synchronized numerical inputs, or **Hex** color pickers and text fields.
  - All cubic Bezier curve interpolations and handle tangents are computed internally in **OKlab** 3D Cartesian space for smooth, natural hue and chroma transitions without muddiness.
  - Adjust between **$3$ and $32$ color stops** using the **Color Stops** slider and numerical input embedded directly inside the active palette card. By default, stops are distributed evenly by perceptual arc length while pinning the closest stop to your exact Middle Stop color.
  - **Tonal Color Scale Mode:** Toggle the **Tonal Color Scale** switch at the bottom of the sidebar (off by default) to apply tonal interval weighting across all generated palettes—spacing the first and last intervals at half ($\frac{1}{2}$) the curve distance of interior intervals for finer tonal steps at shadow and highlight extremes while preserving Middle Stop snapping.
  - **Hue-Preserving Gamut Mapping:** Toggle the **Gamut Mapping** switch at the bottom of the sidebar (off by default) to map out-of-gamut colors into the sRGB boundary by stepping **Chroma ($C$)** down while holding **Lightness ($L$)** and **Hue ($H$)** constant—preventing unwanted hue shifts across swatches, sliders, 3D previews, and exports.
  - **Value (Grayscale) Preview:** Toggle the **Value (Grayscale) Preview** switch at the bottom of the sidebar to preview all swatches, 2D editor backgrounds, and 3D curves by their perceptual Lightness ($L$) in grayscale (collapsing Chroma to $0$ visually while keeping underlying colors and hex copy intact)—ideal for verifying value contrast on painting ramps for Infinite Painter without hue distraction.
- **Dual Synchronized 2D Visual Editors:**
  - **Lightness vs. Chroma:** Rectangular cross-section with a live background synced to the Middle Stop's hue.
  - **Hue vs. Chroma (Polar):** Circular cross-section with radial Chroma and angular Hue.
  - **sRGB Gamut Boundary Overlays:** Enabling **Gamut Mapping** in the sidebar also shades out-of-gamut regions in both 2D editors with a $50\%$ opacity black overlay—dynamically synced to the Middle Stop's hue in *Lightness vs. Chroma* and to the Middle Stop's lightness in *Hue vs. Chroma (Polar)*.
  - **Full-Viewport Expand Mode:** Click **Expand** on either 2D editor to enlarge its workspace—including title, cross-section canvas, and reflection buttons—to fill the entire viewport with finer nodes and curve strokes for high-precision adjustments (press **Collapse** or `Esc` to exit).
  - **Link / Unlink Middle Handles:** Toggle the Bézier-handle control in the sidebar beside the Middle Stop's hex input to keep handles aligned in OKlab space, or unlink them to create an intentional sharp pivot. Linking averages the two handle directions while preserving their lengths where the color-space bounds allow.
  - **Global Background Panning:** Drag the canvas background to shift all unlocked stops and handles together along Lightness/Chroma or cylindrical Hue/Chroma. Hold `Shift` while dragging to snap movement to a single axis or cylindrical coordinate.
  - **Quick Reflections:** One-click buttons to invert Lightness around $0.5$, Chroma around $0.2$, or Hue around $0^\circ$.
  - **Stop & Handle Locking:** Lock individual stops (Start, Middle, End Stop) to freeze both the stop node and its attached Bezier control handles across dragging, background panning, and reflection actions.
- **Interactive 3D OKlch Space:**
  - Real-time Three.js visualization of the transition curve and generated color stop spheres inside the OKlch cylinder with orbit, zoom, and pan controls.
- **Collapsible Palette Drawer, Multi-Palette Workflow & Interactive Ghost Curves:**
  - **Minimized Swatch Strip & Expandable Drawer:** On desktop, the collapsed drawer shows every named palette row and an **Add palette** action in one fitted row without horizontal scrolling. On narrow screens, it shows a compact strip of the active palette's swatches. Both layouts support one-click hex copy and inline confirmation. Click the **Output Palettes & Export** tab on the bottom-right edge to expand the full multi-palette drawer (press `Esc`, click the backdrop, or click the tab again to minimize).
  - **Multi-Palette Management, Naming & Drag Reordering:** Create multiple independent palette rows (**Add palette** creates a fresh default palette with five stops), give each palette a custom name (used in row headers, ghost tooltips, and CSS variable names), click any row to select it for editing, customize per-palette stop counts on the active card, optionally synchronize stop counts across all palettes with the link toggle (off by default; new rows inherit the synchronized count), drag the six-dot grip handle on the left of any row to reorder palettes vertically, and delete extra rows.
  - **Click-to-Copy Swatches:** Click any output color swatch—in either the minimized strip or the expanded palette rows—to copy its uppercase hex code to the clipboard.
  - **Interactive Ghost Curves & Stop Markers:** Non-selected palettes remain visible at $25\%$ opacity (both curves and stop markers) across both 2D editors and the 3D cylinder view so you can compare and harmonize ramps—hovering highlights an inactive curve in the 2D editors, and clicking any inactive curve or stop marker in either 2D editor or the 3D space switches directly to that palette row.
- **Session Auto-Save, Undo / Redo, Config JSON, Adobe, CSS & Infinite Painter Export:**
  - **Session Auto-Save (`localStorage`) & Reset:** Automatically saves all palette rows, active selection, the shared **Palette Name**, stop counts and their synchronization setting, locks, middle-handle link states, and sidebar switches (**Tonal Color Scale**, **Gamut Mapping**) to `localStorage` on every edit so refreshing the tab or closing the PWA never loses unsaved work. **Value (Grayscale) Preview** is temporary UI state and is not saved. Click **Reset** below the Undo/Redo buttons in the sidebar header (with a confirmation dialog) to clear saved session data and restore the default palette.
  - Multi-step **Undo** (`Ctrl+Z` / `Cmd+Z`) and **Redo** (`Ctrl+Y` / `Cmd+Shift+Z`) up to $50$ steps.
  - **Shared Palette Name:** Set once in the sidebar above the stop controls. It defaults to **OKlch Color Shift** and is used by all named exports; clearing the field restores that default. Downloaded files use a filename-safe version of the name, with spaces and unsafe filename characters converted to hyphens. The name is saved in the session and Config JSON.
  - **Export Adobe Swatch Exchange (`.ase`):** Export all palette rows into one `.ase` file named from the shared Palette Name. Each group is named `<Palette Name> - <palette row name>` and its swatches `<Palette Name> - <palette row name> - <zero-padded number>`. Choose **Normal**, **Global**, or **Spot** swatches. The live preview shows compact grouped swatches with names and colors in tooltips.
  - **Export PNG Swatch Cards (`.png`):** Download all palette rows as unlabeled, transparent PNG reference cards with 24 × 24 pixel color squares for sampling in painting apps. The filename uses the shared Palette Name.
  - **Export CSS Custom Properties (`.css`):** Opens a live preview dialog to export all palette rows as `:root` CSS variables in `oklch()`, `hex`, or `Both` formats. The shared Palette Name becomes the variable prefix, converted to lowercase with spaces and invalid CSS characters replaced by hyphens; palette and swatch name segments are separated by `--`. Exports respect active **Gamut Mapping** and include one-click **Copy CSS** and **Download `.css`**.
  - **Export Config JSON & Import Config JSON:** Save your complete multi-palette workspace configuration, including the shared Palette Name (all rows, stops, Bezier handles and link states, lock states, stop counts and synchronization setting, Tonal Color Scale, Gamut Mapping, and active selection) to a `.json` file and reload it anytime. Workspaces support up to 32 palettes; imports are schema-validated, limited to 1 MiB, and confirmed before replacing the current workspace.
  - **Export Infinite Painter (`.clrs`):** Directly export all palette rows together; the shared Palette Name is written to the `.clrs` file's `name` property and used as its filename.
  - **Export format contracts:** ASE files are emitted as version 1.0; CSS accepts only `oklch`, `hex`, or `both`; PNG downloads use `image/png`; and configuration JSON uses session schema version 2. Infinite Painter `.clrs` files retain the compatible JSON shape with `name` and signed ARGB `colors` fields.
- **Progressive Web App (PWA) Support:**
  - Includes a web app manifest (`manifest.webmanifest`), custom icons, and a Service Worker (`sw.js`) for offline caching, allowing you to install the generator from supported desktop and mobile browsers as a standalone offline-capable app.
- **Responsive Cross-Device Layout:**
  - Uses dynamic viewport sizing (`100dvh`) on desktop and tablet screens with a compact, expandable bottom palette drawer so editors remain unobstructed, and adapts into a single-column scrollable layout on narrow screens.

## Getting Started

This project is a zero-build web application with a modular static-file structure.

1. **Run Locally:** Download or clone the repository and open `index.html` in any modern web browser. For local PWA/service-worker behavior, serve the repository over HTTP.
2. **Host Online:** Upload the files to GitHub and enable **GitHub Pages** to use it from anywhere.
3. **Install as PWA:** Open the hosted page in Chrome, Edge, or Safari and use your browser's **Install App** / **Add to Home Screen** option for standalone offline access.

## Architecture

- `index.html` contains the application markup, bootstrap, and central update flow.
- `index.html` coalesces interactive redraws and coordinates editor, palette, and export UI updates.
- `editor-2d.js` handles the LC/HC editor backgrounds, SVG rendering, and pointer interactions.
- `palette-3d.js` initializes and updates the on-demand Three.js visualization.
- `export-ui.js` handles export dialogs, previews, file downloads, and configuration import; export data generation remains in `export-formats.js`.
- `color-math.js` provides the color conversions, gamut mapping, curve sampling, and palette generation independently of the DOM.
- `gamut-overlays.js` contains the LC/HC gamut checks and canvas pixel compositing used by both 2D editor backgrounds.
- `app-state.js` contains palette validation, versioned session migration, import limits, snapshots, undo/redo history, and reorder/synchronization helpers.
- `export-formats.js` validates and builds ASE, CSS, PNG-card draw plans, and Infinite Painter export payloads.
- `styles.css` contains the reusable application styles.
- `sw.js` caches the HTML entry point and all local modules for offline startup.

The app remains build-free: these files are loaded directly by the browser.

## Tests

Run the dependency-free correctness suite with Node.js 18 or later:

```sh
npm test
```

The suite includes LC/HC gamut-boundary transitions, custom-lightness HC checks, grayscale-preview overlay pixels, and session migration/import validation. Grayscale preview remains transient and is excluded from session data and undo snapshots.

## Controls & Shortcuts

| Action | Control / Shortcut |
| :--- | :--- |
| **Set Shared Export Name** | Edit **Palette Name** above the stop controls in the sidebar |
| **Adjust Curve Shape** | Drag any unlocked stop node or Bezier control handle in either 2D editor |
| **Link / Unlink Middle Handles** | Click the Bézier-handle toggle beside the Middle Stop's hex input in the sidebar |
| **Synchronize Palette Stop Counts** | Toggle the link icon after **Color Stops** in the expanded palette drawer |
| **Fine-Tune Stop Values** | Use the $L$, $C$, $H$ sliders, synchronized numerical boxes, or Hex inputs |
| **Lock Stop & Handles** | Click the lock icon next to Start, Middle, or End Stop |
| **Toggle Tonal Color Scale** | Flip the **Tonal Color Scale** switch at the bottom of the sidebar |
| **Toggle Gamut Mapping & Overlays** | Flip the **Gamut Mapping** switch at the bottom of the sidebar |
| **Toggle Value (Grayscale) Preview** | Flip the **Value (Grayscale) Preview** switch at the bottom of the sidebar |
| **Expand / Collapse 2D Editor** | Click **Expand** in the editor header (`Esc` to exit full-viewport mode) |
| **Pan All Unlocked Stops** | Click and drag the background of either 2D editor |
| **Axis / Coordinate Snap** | Hold `Shift` while dragging the 2D editor background |
| **Switch Active Palette** | Click any palette row in the drawer or click an inactive ghost curve/stop in the 2D or 3D editors |
| **Expand / Minimize Palette Drawer** | Click the **Output Palettes & Export** tab at the bottom-right (`Esc` or click backdrop to minimize) |
| **Reorder Palette Rows** | Drag the six-dot grip handle on the left of any palette row |
| **Copy Swatch Hex Code** | Click any generated color swatch in the minimized strip or palette rows |
| **Orbit / Zoom 3D View** | Left-click drag to rotate, scroll to zoom, right-click drag to pan |
| **Undo / Redo** | Toolbar buttons or `Ctrl+Z` / `Ctrl+Y` (`Cmd+Z` / `Cmd+Shift+Z` on Mac) |
| **Reset All Palettes** | Click **Reset** below the Undo/Redo buttons in the sidebar header |

## Built With

- **HTML5 Canvas & Inline SVG** — 2D color space gradients, sRGB gamut overlays, interactive Bezier editors, and clickable ghost curve layers
- **Vanilla JavaScript (ES6+)** — OKlch/OKlab color math, hue-preserving sRGB gamut mapping, arc-length and tonal-weighted sampling, `localStorage` persistence, Adobe Swatch Exchange, PNG, CSS, JSON, and `.clrs` exports
- **Three.js** — Interactive 3D cylindrical space visualization with raycasted ghost curve selection
- **Tailwind CSS** — Responsive UI styling
- **Web App Manifest & Service Worker** — Installable PWA support with offline caching

## License

This project is open source and available under the [MIT License](LICENSE).