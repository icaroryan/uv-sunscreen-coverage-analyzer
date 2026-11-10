# Lume UV v12 — assisted region painting

- Replaces the persistent sampler with committed assisted paint strokes. Each stroke and its expanded region form one undo step; previous regions stay fixed.
- Region growth uses averaged, locally smoothed image neighborhoods, a robust stroke tone, spatial limits, hard gap/exclusion barriers, and binary cleanup. Fine acquisition grain does not fragment the interior into a stippled overlay.
- Adds freehand Outline & fill for explicit region interiors. Pixel-center scanlines clip filled regions to reviewed anatomy and preserve excluded artifacts.
- Preserves original photo appearance; unmarked skin has no red tint by default. Optional gap tint and outline-only review affect display only.
- Keeps the filename-plus-six-values report and copy/download controls unchanged.

Verification: 63 tests passed across seven files; TypeScript and Vite production build passed; diff whitespace check passed. New synthetic checks cover noisy solid regions, coarse acquisition grain, hole handling, spatial locality, hard barriers, committed fills, outline interiors, and transparent/outline-only overlays.

The attached reference photo was exercised locally: forehead/cheek/chin strokes produced editable solid regions, a closed chin outline filled its interior, Undo/Redo restored the full shape in one action, and outline-only review preserved the score. The seven-line report remained consistent. The painting controls were checked at 390 px width. Reference images and screenshots containing the supplied photograph are kept outside the repository and deployment.
