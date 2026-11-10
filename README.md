# Lume UV

A bilingual, privacy-first UV sunscreen coverage visualizer. Lume UV turns a facial UV image into an editable, zone-based estimate entirely in the browser.

## Highlights

- English and Brazilian Portuguese UI; language changes preserve the active review.
- Local JPG, PNG, and WebP input with preflight validation and no upload service.
- Locally hosted MediaPipe Face Landmarker with 478-point facial geometry.
- Multi-face selection instead of guessing on comparison images.
- Reviewer-confirmed skin, eye-opening, and lip contours; dragging one control leaves every other visible control exact, and metrics stay locked until confirmation.
- Edge-specific Add point mode and Ctrl/Cmd + click promote an existing dense knot without changing the curve or mask until it is moved.
- Smooth display/mask parity, topology-safe drag backoff, exact displayed-pixel keyboard nudging, and independent undo/redo for boundary edits.
- Landmark-derived face masks and anatomical zones in the same intrinsic pixel grid as the UV analysis.
- Original, split comparison, and coverage-map views.
- Manual coverage painting by default: unselected usable skin is a gap; anatomy/artifact exclusions never count as gaps.
- Sample-based coverage: matching grows from a small painted reference, stops at edges/gaps/exclusions, and supports additional references for separate regions; automatic thresholding remains optional.
- Live sampling, threshold, and overlay controls.
- 1×–8× focal zoom, hand/Space panning, and intrinsic 1–96 px brush sizing.
- Continuous brush corrections for visible coverage, gaps, and excluded artifacts; local Restore automatic plus undo/redo.
- Reviewer-triggered likely-glare exclusion that never silently counts a bright reflection as covered.
- Overall estimate plus forehead, nose/philtrum, left-cheek, and right-cheek/chin breakdowns.
- Per-image total face, eye, lip, other excluded, usable, applied, and gap areas in analysis pixels², plus applied percentage to two decimals.
- Copy the report directly, or download TXT, JSON, or CSV. Each contains only the original filename and six requested measurements (total, eyes, lips, usable, applied, and applied percentage).
- Responsive desktop/mobile layouts and reduced-motion support.

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173` (or the port shown by Vite).

## Verify

```bash
npm run test
npm run build
```

The project includes focused tests for thresholding, dynamic control promotion, fixed-control deformation, sampled-curve continuity, render/mask parity, topology safety, feature exclusions, viewport math, exact coverage math, continuous brush masking, local restore, and glare-candidate conservatism.

## Deploy

The app builds to a static `dist/` directory and requires no server or environment variables. A committed `vercel.json` provides a ready-to-import Vercel configuration for the private GitHub repository.

See [`DEPLOYMENT.md`](DEPLOYMENT.md) for Vercel dashboard and CLI instructions, generic static-host requirements, WASM/model checks, and the post-deployment privacy checklist.

## Method and limitations

The app first detects facial landmarks on the oriented analysis canvas. It traces the detected face oval and subtracts only the ocular openings and vermilion-lip surface, preserving eyelid, medial-canthal, and philtrum skin for review. Multiple faces require an explicit selection. Failed detections enter a clearly labeled manual contour workflow—there is no automatic centered-ellipse scoring path.

After the reviewer confirms the boundary, manual mode counts only painted coverage. Sample mode uses the median tone of each painted reference plus adjustable tolerance and connected region growth; it does not infer a sunscreen type or UV protection. Optional automatic mode classifies relative luminance with an Otsu-derived threshold. Darker pixels can be consistent with absorption by some UV-filtering formulations, but a post-application image alone cannot distinguish sunscreen from melanin, hair, shadow, or every artifact. For a research endpoint, use registered clean-skin and post-application UV frames plus a fixed acquisition and product/camera calibration protocol. See [`docs/FACE-MAPPING-METHOD.md`](docs/FACE-MAPPING-METHOD.md).

The result is an educational/research image-segmentation estimate. It does **not** measure SPF, UVA balance, film thickness, protection duration, or clinical risk. Camera hardware, lighting, skin features, cosmetics, and sunscreen formula can all change the image. A high score is not proof that it is safe to remain in the sun.

## Proof artifacts

The current proof manifest is [`artifacts/PROOF.md`](artifacts/PROOF.md). Version 5 screenshots and the demo video are under `artifacts/v5/`. Superseded local proof campaigns are intentionally excluded from source control.

## Pinned model assets

- `@mediapipe/tasks-vision` 1.0.1, Apache-2.0.
- Face Landmarker float16 v1, self-hosted at `public/models/face_landmarker.task`.
- SHA-256: `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`.
- A same-origin content-security policy blocks external runtime connections; model and WASM files load locally.
