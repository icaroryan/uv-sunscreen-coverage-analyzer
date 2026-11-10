# Lume UV v11 — minimal reports and connected samples

The report preview, copy action, and TXT/CSV/JSON downloads now contain exactly the original filename and six requested measurements. There are no participant fields, timestamps, settings, zone breakdowns, extra area fields, or explanatory paragraphs in the exported content.

- `simple-report.png`: the seven-line Portuguese report and copy confirmation.
- `mobile-report.png`: the complete report and copy/download controls at 390 px width.
- `sample-report.txt`: actual downloaded seven-line report from the browser check.
- `connected-sample.png`: the new sample matching stays localized around a painted cheek reference. This example used 725 reference pixels and selected 10599 applied pixels (3.91%). A separate second reference expanded the result; undo restored the initial sample and values.

Sampling now uses the median tone of each connected reference patch, connected growth from painted seeds, and intensity-edge checks. Marked gaps, anatomical exclusions, and artifact exclusions stop growth. New tests explicitly verify that disconnected regions with the same tone are not selected, that a second reference enables a separate region, that distinct sample tones do not accept all intermediate brightnesses, and that row wrapping/diagonal jumps cannot join regions. The sample brush starts at 8 px and the source remains more visible while sampling.

`npm test`: 63 tests passed across six files, including exact copy arguments and clipboard-denied fallback selection. The browser acknowledged the copy action and the downloaded TXT matched the seven-line preview. `npm run build` and `git diff --check`: passed.
