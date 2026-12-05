# Copilot Instructions

## Project

- This is a zero-build, browser-only JavaScript application.
- Run it as static files; do not introduce a bundler or package build step unless explicitly requested.
- Serve over HTTP for local testing when PWA or service-worker behavior is involved.
- Keep the existing direct browser module structure and the `node --test` test suite.
- Use the existing architecture:
  - `index.html`: application markup, bootstrap, and central update flow.
  - `app-state.js`: state validation, migration, snapshots, undo/redo, and palette helpers.
  - `color-math.js`: OKLab/OKLCH conversions, gamut mapping, curve sampling, and color generation.
  - `gamut-overlays.js`: gamut checks and canvas overlay compositing.
  - `editor-2d.js`: 2D SVG and pointer interactions.
  - `palette-3d.js`: Three.js 3D visualization.
  - `export-formats.js`: export payload generation and format validation.
  - `export-ui.js`: export dialogs, previews, and downloads.
  - `styles.css`: application styling.
  - `sw.js`: PWA install and offline caching.

## Service Worker Cache Policy

- Treat `CACHE_NAME` in `sw.js` as a release-only cache version.
- Do not change `CACHE_NAME` for feature work, bug fixes, refactors, dependency updates, or routine commits.
- Do not calculate or generate cache suffixes from commit hashes, timestamps, build IDs, or random values.
- Bump `CACHE_NAME` only during the project's GitFlow release process, and normally on the release branch immediately before the release is finalized.
- Set `CACHE_NAME` to `oklch-palette-v<package.json version>` so the cache name matches the release SemVer.
- Set `package.json.version` and `CACHE_NAME` from the release branch version; do not maintain separate release counters.
- Use `npm run prepare-release` on a `release/X.Y.Z` branch to synchronize versions, run tests, and commit only `package.json` and `sw.js` before finalizing the release.
- Never use an ordinary develop, feature, or hotfix commit as a reason to bump the cache version.
- Cache activations should continue to remove old caches so the cache version can remain stable between releases.

## Implementation Rules

- Make the smallest complete change that addresses the request.
- Follow existing vanilla JavaScript, browser-global, and DOM patterns; avoid unnecessary dependencies.
- Keep pure color/state/export logic independent from DOM code where practical.
- Use Phosphor Icons Regular for UI glyphs via the inline SVG sprite in `index.html`; do not add icon fonts, CDN requests, or runtime dependencies. Keep icon uses `currentColor`-compatible and `aria-hidden`; leave functional SVG visualizations and app/favicon images unchanged unless requested.
- Preserve current public behavior unless an intentional behavior change is explicitly requested.
- Preserve session schema validation and backward-compatible migration.
- Preserve transient Value (Grayscale) Preview state: it must not be written to session data or undo snapshots.
- Preserve hue-preserving gamut mapping and existing 3-stop to 32-stop palette limits.
- Preserve the 32-palette import limit and 1 MiB configuration size limit.
- Preserve the existing 50-step undo/redo history limit.
- Update `sw.js` asset lists when an entry-point HTML or static asset dependency is added or removed.
- Update `README.md` only for directly related user-facing behavior or controls.

## Testing

- Run `npm test` after code changes.
- Node.js 18 or later is required.
- Add focused tests in `tests/` for behavior that is newly introduced or fixed.
- Cover state migration and import validation, OKLab/OKLCH math, gamut boundaries, preview overlays, and export format contracts when touched.
- For PWA changes, also verify static asset caching, navigation fallback, and service-worker activation without introducing cache-version churn outside the release process.
