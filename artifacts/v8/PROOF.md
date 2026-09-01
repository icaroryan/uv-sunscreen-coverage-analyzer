# Lume UV v8 — precision handle proof

This proof set documents the revised contour-point interaction for fine anatomical review, especially at the nostrils.

## Deliverables

- `screenshots/01-hollow-controls-100-en.png` — complete face at 100% with compact hollow handles.
- `screenshots/02-nostril-precision-800-en.png` — nostril review at 800%; the portrait enlarges while handle size remains constant.
- `screenshots/03-hollow-controls-mobile-en.png` — phone-width editor with compact controls and touch-sized invisible targets.
- `screenshots/04-video-proof-sheet.png` — three inspected demo-video frames.
- `video/lume-uv-precision-handles-demo-v8.mp4` — 11.2-second H.264 demo, 1280 × 720 at 30 fps.
- Video SHA-256: `1292f297baeccb047d8c40804dab4b8af44d62ecf8d01c8f4e53ff5357320dc3`.

## Interaction changes

- Visible point radius is now independent of editor zoom. At 800%, the image gains eight times the detail while feature rings stay approximately 6.5 screen pixels across.
- Feature points are smaller than outer-face points because eyes, brows, lips, and nostrils require finer placement.
- Every marker has a translucent hollow center, preserving the image beneath it.
- The selected marker becomes fully transparent and displays four short precision ticks around an unobstructed center.
- A separate invisible hit circle remains much larger than the visible ring. Coarse pointers receive an expanded target without enlarging the artwork.
- Selection persists after clicking so the reviewer can inspect the exact point before dragging or using one-pixel arrow-key adjustments.
- Deleting a selected point clears selection instead of visually transferring it to a neighboring point.

## Verification

- Live browser QA covered 100% and 800% zoom, panning to both nostril contours, persistent selection, and an undoable one-pixel keyboard adjustment.
- The responsive editor was inspected at 390 × 844.
- `npm test -- --run`: 45/45 tests passed.
- `npm run build`: TypeScript and Vite production build passed.
- `git diff --check`: passed.
