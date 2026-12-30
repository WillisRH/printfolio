# Printfolio

Open **[dist/index.html](dist/index.html)** in a modern desktop browser. Keep the rest of `dist` alongside it. The built app works offline without a server, account or installation.

## Arrange and print

1. Choose **Add photos** or drop files onto the workspace. The first valid import replaces the eight sample illustrations. Further imports append in file-list order. Unreadable or unsupported files are skipped.
2. Drag thumbnails to reorder. On touch screens, select a photo and use the arrows or enter a new position. With a thumbnail focused, use **Alt + arrows** to move, **Alt + Home/End** to send to either end, **Enter** to edit its position, or **Delete** to remove it.
3. Choose a paper size, orientation and grid. Margins and spacing use millimeters. **Fit** preserves the whole picture. **Crop** fills the frame by trimming the edges. Optional cut guides mark occupied cells. The last page keeps empty spaces.
4. Use the page arrows or type a page number. Click the zoom percentage to fit the sheet. Zoom only affects the preview.
5. **Print** opens the browser dialog for all sheets. Match the selected paper and orientation, use actual size (100%), one page per sheet, no extra margins, and disable headers and footers. Check the dialog preview before committing. Choose a local printer or save a PDF locally to keep output on the device.

## Polaroid prints and photo filters

Select a photo and open **Photo filters & frame**, or focus its thumbnail and press **F**. Use the arrows to edit another photo. Edits apply immediately and follow each photo when reordered.

- Toggle **Polaroid frame** for just this photo. Framed and plain pictures can share any grid. Each card fits its own slot at 88 × 107 proportions, with a square image window and a wider white bottom border. The switch shows the finished size. **Fit** preserves the whole image. **Crop** fills the window. Enable **Cut guides** for trim lines around the actual cards. Preview shadows never print.
- Choose Warm, Cool, Vivid, Mono, Sepia, Fade or Rose and adjust **Strength**. **Original** or **Reset color** clears only that photo’s filter. The frame has its own switch.

## Make a flipbook

1. Choose **Flipbook → Choose MP4**, or drop a single MP4 into the workspace. Switching between Photos and Flipbook keeps both layouts in this tab.
2. Enter start and end times in seconds or pause the video and choose **Use playhead** under either time. The initial selection covers up to four seconds. Choose **2–120 frames** and select **Create frames**. You can cancel without changing the previous book.
3. In **Flip preview**, press Play or scrub through the cards. Focus the preview to use Left/Right, Home/End and Space. Playback speed affects the preview only. With reduced motion, pages change without the turn effect.
4. Reorder or delete frames like photos. **Edit clip** lets you change the selection or source. Creating a new sequence replaces this book, including any manual rearrangement.
5. Check **Print layout**. Choose 1, 2, 3, 4, 6, 8, 9, 10, 12, 15, 16, 18, 20 or 24 cards per sheet. The default is ten, with cut guides and a numbered left binding strip up to 6 mm wide. Both options can be turned off. Changing grids keeps the frame order. **Print** always prints the active workspace’s sheets, even in Flip preview. Print single-sided, cut out the cards, stack with number 1 on top and bind the left edge.

MP4 support depends on your browser’s codecs. Extraction samples evenly from the start up to (but excluding) the end. Very short selections or low frame rates can yield repeats. Each sampled frame becomes a local JPEG up to 1280 pixels on the long edge. Long or high-resolution clips can take time to seek. Use fewer frames if needed. The video and audio are never included in print output.

## Match the paper in your printer

**Paper type** changes the screen simulation, recalls your own color adjustments and shows the matching media instructions. It cannot set printer media. **Paper size** controls dimensions separately.

### Compare paper appearances

**Simulate paper** is on by default in Photos and Flipbook. Switch between HVS and photo paper to compare the sheet or flip preview. The caption identifies the selected paper and whether the simulation is active. The HVS example softens contrast and saturation and lifts shadows. The photo paper example adds contrast and saturation. These are illustrative choices without printer, ink or paper measurements. They cannot predict a particular print.

Turn **Simulate paper** off to see only your printable edits. The switch is remembered separately in each workspace for this session. Thumbnails and the filter editor always show the edits alone. The simulation is applied last, only to images in the on-screen preview. **It never affects browser printing or PDF export.** If you have set different **Print color** adjustments for the two papers, those edits still change the output when you switch paper. Start with both at Neutral to compare the simulation alone.

### Print color and test prints

1. Choose **HVS (plain)** or **Photo paper**. Open **Print color**. Both start at neutral. Each workspace keeps separate adjustments for each paper until you reload or close the tab.
2. In your print dialog or driver choose **Plain Paper** for HVS or the correct photo finish, such as glossy or matte. Follow your manufacturer’s instructions for the printer, ink and paper. If supported, select its matching ICC profile in the OS or driver. Use one color manager. When the driver manages color, let it handle profile conversion. If another color-managed workflow converts to the printer profile, disable extra driver color correction to avoid a second conversion.
3. Turn off **Simulate paper** and start with a neutral test page of familiar colors, grays, highlights and shadows. Let the sheet dry and compare under consistent lighting. Make small changes to **Brightness**, **Contrast**, **Saturation** or the red, green and blue channel gains. Record the settings and repeat with the same media and print quality. The in-app **Test print guide** explains this process.
4. **Reset color** in Print color restores just that paper in this workspace. **Reset** in Print settings restores the workspace layout and both paper adjustments. Neither clears individual filters or frames.

The browser applies a shared sRGB color matrix after individual looks, only to images. At neutral the matrix is bypassed. The same image elements drive the sheet preview and printing. Originals stay intact. Large adjustments can clip colors. Browsers can rasterize effects at print time, and the driver, ink, paper and viewing light affect results. This is a visual adjustment tool without ICC soft proofing, profile installation, printer control or instrument-based calibration.

**Research context.** Coating affects inkjet tone values, color gamut and color differences. [Ozcan & Tutak, Coloration Technology 137 (2021)](https://doi.org/10.1111/cote.12540). ICC-based color management and color accuracy are discussed by [Kaiser, Radioelektronika (2009)](https://doi.org/10.1109/RADIOELEK.2009.5158759). Neither provides a universal HVS-to-photo-paper contrast adjustment. Printfolio applies no automatic paper correction to printed output.

## Privacy and limits

Files live in the current tab. Reloading or closing discards the layout. The app sends no photos to a server. It supports browser-decodable JPEG, PNG, WebP, AVIF, GIF and BMP files. Animated files print as still images. Very large batches can use substantial memory.

Browser dialogs and printer drivers may override CSS paper dimensions, scale the page or clip unprintable edges. Leave a suitable margin unless the printer supports borderless output. Verify exact sizing on a test sheet.

Interface motion follows your system’s reduced-motion preference. All animations and transitions are disabled for printing.

## Development and checks

The Astro source lives in `src`. The editor and illustrations are in `public`. The ready-to-open build is in `dist`.

- Rebuilding requires Node.js (tested with 24.13) and Astro 7.5.3. Run `npm run build` or use `npm run dev` for development.
- `npm test` checks the built files with Node alone. `npm run test:browser` runs offline Chromium tests with Playwright Core, pdf-lib and axe-core. Set `BROWSER_PATH` to an existing Chromium executable if needed. The video tests use an existing FFmpeg executable on PATH with libx264 and libvpx-vp9 to generate local fixtures. The app itself needs no FFmpeg. Tests cover 101 images, real MP4 sampling, accessibility and PDF output across seven paper sizes.
- Run `npm run benchmark` to time editing operations on 240 generated local PNGs. To compare builds, run `node tests/performance.mjs path/to/previous/dist dist`. See [benchmark results and scope](PERFORMANCE.md).
- Tool versions are listed in `package.json`. To reuse existing packages elsewhere, set `TOOL_ROOT` to the directory containing `node_modules` for Astro and Playwright Core, and `CHECK_ROOT` likewise for pdf-lib and axe-core. Sharp is only needed to regenerate the bundled illustrations with `node scripts/postcards.mjs`.
