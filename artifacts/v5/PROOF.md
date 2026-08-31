# Lume UV v5 — precision review proof

This proof set documents the homepage redesign, dynamic edge controls, zoom/pan workflow, pixel-accurate correction tools, conservative glare review, and English/Portuguese responsive states requested for v5.

## Demo video

- `video/lume-uv-precision-review-demo-v5.mp4`
- 26.87 seconds, H.264, 1280 × 720, 30 fps, `yuv420p`, fast-start MP4.
- Sequence: research homepage → Portuguese mobile homepage → add an edge control → move locally and zoom/pan → reviewer-confirmed coverage → explicit glare exclusion → full-viewport zoom → Portuguese mobile correction → contact sheet → automated verification.
- SHA-256: `64877a1965323e8c410445adfa5dc4ec6a6f71058e4c00beca2c37b1760b597c`.
- `video/video-proof-sheet.png` contains eight inspected, non-transition timestamps.
- `make-proof.sh` reproducibly rebuilds the captioned slides, contact sheet, MP4, inspection frames, metadata, and checksum.

## Browser screenshots

- `screenshots/01-home-desktop-en.png` — redesigned English desktop homepage with a single-source, geometrically aligned UV/map comparison.
- `screenshots/02-home-method-en.png` — method and research-safety content below the fold.
- `screenshots/03-boundary-baseline-en.png` — baseline reviewer boundary before a new control is added.
- `screenshots/04-added-edge-control-en.png` — Ctrl/Cmd edge insertion increases visible controls from 25 to 26 without initially changing the contour or mask.
- `screenshots/05-moved-added-control-en.png` — the promoted control moves locally while neighboring visible controls remain fixed.
- `screenshots/06-zoomed-boundary-en.png` — 2.46× boundary editing with pan mode at the forehead.
- `screenshots/07-reviewed-coverage-en.png` — accepted facial ROI and unlocked coverage review.
- `screenshots/08-glare-assist-en.png` — explicit reviewer action excludes 4,704 likely-glare pixels instead of labelling them covered.
- `screenshots/09-8x-one-pixel-en.png` — 8× pixel view and exact 1 px brush control.
- `screenshots/10-home-mobile-pt.png` — Portuguese homepage at a phone viewport; the comparison preserves its portrait aspect ratio on small screens.
- `screenshots/11-boundary-mobile-pt.png` — Portuguese touch boundary workflow.
- `screenshots/12-added-control-mobile-pt.png` — persistent touch add-point mode with a promoted local edge control.
- `screenshots/13-precision-mobile-pt.png` — 2.46× mobile editor with the 1 px numeric brush setting.
- `screenshots/14-one-pixel-edit-mobile-pt.png` — a real 1 px paint action with live crosshair and enabled Undo.
- `screenshots/15-proof-contact-sheet.png` — six-state visual summary; SHA-256 `6dcbfd50c29864c37c37e612e9c5aec15c8067965add1b3fb90988e1e1e5766b`.
- `screenshots/16-full-viewport-zoom-en.png` — 1.82× zoom expanding across the complete dark work area rather than clipping inside the fitted-image rectangle.

## Interaction evidence

- The homepage comparison now uses one aligned visual source for the portrait, facial contour, feature exclusions, reviewed map, and split line. The previous independently scaled decorative SVG overlay has been removed, eliminating geometry drift.
- The desktop crop is centered on the complete facial contour; mobile switches to the source portrait ratio so the full boundary remains visible.
- Adding a control promotes a hidden knot already on the selected visible-control arc. The mask and rendered contour are identical at promotion time; no random point is appended.
- Promoted controls participate in the same independent-handle logic as the original controls. Only the selected point moves, while the adjacent curve reconnects through the shared smooth sampler.
- Added controls can be removed with Delete/Backspace. Boundary promotion, movement, removal, reset, undo, and redo use geometry snapshots.
- Zoom is bounded to 1–8×. The complete dark work area is now the viewport, so the fitted image expands into its previously empty margins. Buttons, Ctrl/Cmd + wheel or trackpad pinch, Space/middle-button drag, and the persistent hand tool share fitted-content-aware clamping.
- A non-passive wheel listener is attached only to the image viewport. Ctrl/Cmd-wheel is intercepted there for editor zoom, while the same gesture remains available to the browser outside it.
- Brush diameter is measured in source-image pixels, from exactly 1 px through 96 px. Fast pointer/pen input is rasterized as continuous capsules, preventing gaps between pointer events.
- Covered, gap, exclude, and restore-automatic are separate tools. The live cursor shows the true footprint or a small crosshair at sub-visible sizes.
- Likely glare is a conservative review aid. It never changes pixels to covered; a reviewer must explicitly exclude candidates from the denominator, and the restore tool can reverse local decisions.

## Automated verification

- `npm test -- --run`: 41/41 tests passed across three files.
- `npm run build`: TypeScript and Vite production build passed.
- Geometry tests cover promotion identity, same-edge selection, cyclic seams, independent promoted-anchor movement, mask parity, contour safety, and existing fixed-anchor behavior.
- Viewport tests cover cursor-anchored zoom, pan clamping, 1× reset, transformed coordinate mapping, and shared zoom bounds.
- Analysis tests cover exact 1 px stamps, horizontal and diagonal continuous capsules, structural-mask clipping, restore-automatic behavior, coverage metrics, glare localization, and rejection of uniform bright regions.
- Live browser QA covered desktop and mobile, English and Portuguese, explicit add-point mode, reviewer acceptance, fitted full-viewport zoom, 2.46× pan, 8× pixel view, glare exclusion, a real undoable 1 px action, and the final responsive homepage.

## Research-safety boundary

- The demo portrait is a synthetic functional fixture, not clinical data, demographic validation, or segmentation ground truth.
- The in-app browser used for this capture could not create the WebGL context required by MediaPipe, so this proof campaign exercised the explicit manual-geometry fallback and reviewer gate. A metric was not exposed until the facial ROI was accepted.
- Single-image glare detection is heuristic and unvalidated. Bright bare/low-protection skin and specular glare can be ambiguous in conventional UV photographs, so the interface exposes exclusion as a reviewer decision rather than an automatic coverage claim.
- Visible UV absorption is not an SPF measurement, diagnosis, or proof of adequate protection. Camera, illumination, polarization, skin, and formulation remain acquisition variables.
