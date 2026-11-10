# Lume UV v10 — reviewer-selected coverage and area reports

- `report.png`: Portuguese report showing the original image name and all area measurements.
- `mobile-sample.png`: sample tool and learned coverage at a 390 px viewport width.
- `sample-report.txt`: actual browser-downloaded text report for the simulated sample.

Verified manual mode starts at zero coverage and a brush stroke updates applied/gap counts. Verified sample mode blocks export until an eligible reference is painted, learns a brightness band from the painted cheek, and restores the same reference and results through undo/redo. Switching English to Portuguese retains the active analysis. The sampled demonstration produced 221939 applied pixels / 270873 usable pixels = 81.93%; total face area was 300909 pixels, with 6985 eye, 12536 lip, and 10515 other excluded pixels.

`npm test`: 55 tests passed across five files. `npm run build`: TypeScript and Vite production build passed. `git diff --check`: passed.
