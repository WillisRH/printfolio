# Editing performance

The benchmark compared the original three-mode build with the updated build including per-photo frames and print color. These are medians of five runs per build on the same Windows machine with offline headless Chromium 156.0.8078.4. Lower times are better.

| Batch | Previous | Updated | Time saved |
| --- | ---: | ---: | ---: |
| 24 alternating adjacent keyboard moves | 1,145.1 ms | 94.7 ms | 92% |
| 40 alternating margin changes | 276.3 ms | 118.8 ms | 57% |
| 16 removals from the end | 608.9 ms | 114.3 ms | 81% |
| 40 print contrast adjustments after removals | Unavailable | 122.2 ms | — |

## Reproduce

Run `node tests/performance.mjs` for the current build. For a comparison, supply two directories containing built index.html files, e.g. `node tests/performance.mjs previous/dist dist`. Use the existing Playwright Core and Chromium setup in [README](README.md). No network or user files are needed.

The script alternates build order, opens a fresh page at 1366 × 768 with reduced motion, imports 240 generated 160 × 110 PNG files, and warms up the handlers. Each timing covers browser-side scripting, style recalculation and synchronous layout with a geometry read after each action. The first three operations use neutral print color. The new contrast control is measured separately on the remaining 224 images. Import, decoding, asynchronous painting, video extraction, print spooling and physical printer speed are outside these measurements. Results vary with load, image content and browser.

## What changed

- Reordering used to replace the gallery and recreate every print sheet. The editor now moves the existing thumbnail, updates the affected positions and moves only cells out of order. The benchmark checks for retained first and last sheet nodes. Regression tests check page identity and image order across a 101-image move.
- Appending or removing photos reuses the existing pages and gallery items, updating accessible position labels and filling the affected slots.
- Spacing changes update the shared grid dimensions without rewriting the print stylesheet or remeasuring the photo viewport. Only changing physical dimensions rewrites the page rule.
- A single shared color matrix applies all six print adjustments. Neutral settings skip that filter. The print path still uses original image sources, independent of gallery thumbnail resolution and preview zoom. The browser can rasterize active effects for print. The tests check PDF dimensions, embedded image sizes for unfiltered artwork, and graded colors against actual preview pixels.

