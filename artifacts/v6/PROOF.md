# Lume UV v6 — anatomical exclusion proof

This proof set documents filled eyebrow and nostril exclusions, reviewer-created exclusion regions, deletion of detected points, persistent upload diagnostics, and responsive behavior.

## Demo video

- `video/lume-uv-anatomical-review-demo-v6.mp4`
- 21.57 seconds, H.264, 1280 × 720, 30 fps, `yuv420p`, fast-start MP4.
- SHA-256: `c841df246f101247f2212b924df63cc09fa13250b65fee3187bf2e5788bb156b`.
- `video/video-proof-sheet.png` contains eight inspected timestamps.
- `make-proof.sh` reproducibly rebuilds all captioned slides, the contact sheet, MP4, inspection frames, metadata, and checksum.

## Browser screenshots

- `screenshots/01-filled-eyebrow-nostril-exclusions-en.png` — detected eyebrows and nostrils are closed, filled structural exclusions alongside the eyes and mouth.
- `screenshots/02-smart-custom-exclusion-en.png` — a reviewer-created exclusion is closed over an otherwise unmarked cheek area.
- `screenshots/03-deleted-detected-point-en.png` — the same editor after removing a detected face-boundary control; the custom exclusion remains intact.
- `screenshots/04-mobile-filled-exclusions-en.png` — phone-width editor with anatomical exclusions, review gate, and touch-sized controls.
- `screenshots/05-persistent-upload-error-en.png` — corrupt image input produces a persistent diagnostic modal with stage, file metadata, technical cause, and copy action.
- `screenshots/06-proof-contact-sheet.png` — five-state visual summary; SHA-256 `6c81c28e90402b2de6d3e13af449e5b16e9eb7124ddd1b2862332e12d3cc13b7`.

## Interaction evidence

- Eyebrow polygons use upper and lower MediaPipe landmark chains. Nostril ellipses are oriented from lower-nose landmarks and rotate with the detected face.
- Ctrl/Cmd-click or Smart add inserts on a nearby contour. In empty anatomy, it starts a custom filled exclusion; clicking continues it, clicking its first point or pressing Enter closes it, and Escape cancels it. Pointer dragging samples a freehand loop and closes it on release.
- Delete/Backspace removes any selected control, including detected controls. Topology checks reject edits that would self-intersect, reverse winding, leave the image, or make a contour too small. Undo/redo stores complete geometry snapshots.
- Image decoding has a 12-second timeout and dimension validation. Decode, canvas, pixel-read, analysis, and render failures open a persistent modal instead of leaving a blank workspace.
- English and Portuguese strings cover every new tool, instruction, contour name, and diagnostic action.

## Verification

- `npm test -- --run`: 45/45 tests passed across three files.
- `npm run build`: TypeScript and Vite production build passed.
- `git diff --check`: passed.
- Live browser QA covered desktop and mobile, filled anatomical exclusions, point-by-point custom-area creation and closure, deletion of a detected face point, and a corrupt upload whose error modal remained visible after 5.5 seconds.

## Research boundary

- The interface estimates visible UV absorption; it does not measure SPF or provide a diagnosis.
- Facial landmark geometry is an automated starting point and remains reviewer-controlled.
- Custom exclusions and persistent diagnostics are recorded as part of the review workflow so corrections remain traceable.
