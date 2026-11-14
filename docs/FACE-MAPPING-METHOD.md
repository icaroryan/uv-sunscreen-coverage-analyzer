# Facial mapping method — Lume UV v12

## What changed

Version 1 used fixed, image-relative ellipses. It did not detect a face. Version 2 removes that production path and requires a facial geometry mask before classification.

Version 4 replaces cascading manual contour deformation with a fixed-anchor editor. A reviewer can now correct one visible boundary anchor without displacing any previously placed visible anchor.

Version 5 adds edge-specific control promotion and a pixel-precision review viewport. A reviewer can promote one of the dense hidden detector knots with Ctrl/Cmd + click or the touch-friendly Add point mode. Promotion changes no coordinate, spline sample, or mask pixel; it only makes that existing knot draggable. Zoom, pan, numeric brush sizing, continuous strokes, and local restoration all operate in intrinsic analysis-image coordinates.

The browser now runs the self-hosted MediaPipe Face Landmarker float16 v1 model on the same oriented/downscaled canvas used for analysis. The model produces 478 normalized landmarks. Lume traces the official face-oval, eye, and lip connections, validates their geometry, rasterizes them at pixel centers, and derives zone boundaries from detected brows, nose, and mouth anchors.

If two or more faces are present, no face is selected automatically. The reviewer chooses a numbered outline. If no face is detected, quantitative output remains locked while an explicit manual contour is shown. In all cases a reviewer must confirm the overlay before metrics or export are enabled.

## Coverage selection and area accounting (v12)

Assisted painting is the default. A covered stroke is first painted explicitly, then expanded into a nearby solid region when the pointer is released. The resulting binary mask is committed as covered overrides. Subsequent strokes do not reinterpret earlier regions. Each stroke/fill is one undo step; cancellation restores the previous mask. Manual mode keeps direct brush painting without expansion.

The assistant builds a cached guide at approximately 240 cells on the shorter image dimension by averaging eligible skin pixels, followed by two local Gaussian passes. Major tone differences above 32 levels are not averaged together. Each current stroke learns a median guide tone, with fill reach controlling the accepted tone interval (default ±24; range 4–64). Four-connected growth also limits adjacent tone changes to `max(8, 0.65 × reach)`. A rounded spatial neighborhood around the stroke limits expansion to `face guide width × (0.15 + reach / 240)`, with a six-cell minimum. This prevents long shaded strokes from enabling similarly colored skin across the whole face.

Disk closing (approximately two guide cells) rounds the region and closes fine texture perforations. Enclosed holes up to 64 guide cells are filled; larger unmarked islands remain. Anatomical exclusions and reviewer-marked gaps/artifacts act as barriers. A final seeded connectivity pass prevents cleanup from creating unrelated components across a barrier. Bilinear interpolation followed by a hard 0.5 threshold projects the region back onto the original analysis grid; exact facial and reviewer exclusions are applied again. There are no fractional coverage labels: each eligible pixel is either covered or a gap, and the displayed mask is the one counted in measurements.

The default 12 px brush can add short interior strokes. Additional strokes extend a region. Fill reach affects the next stroke; existing coverage stays fixed. Gap and artifact brushes trim the committed coverage. Appearance can be ambiguous, so the outline tool offers a deterministic alternative: draw a closed freehand contour (release closes it), then fill its full interior using pixel-center scanlines. The fill is clipped to reviewed skin and preserves structural and artifact exclusions. It can deliberately replace earlier gap marks inside the drawn region.

The editor preserves the photo's original RGB appearance. Unmarked skin and excluded anatomy have transparent overlays by default; only covered regions are highlighted, with a boundary stroke. Optional gap tint restores the full class map. Outline-only review removes the highlight interior without changing classification, metrics, or export. The confirmed anatomy toolbar moves away from the forehead to keep the image clear while painting.

Optional automatic mode retains Otsu thresholding and isolated-noise cleanup.

Area Total is the pixel count inside the reviewed face before exclusions, not the whole photograph. Eye and lip areas are clipped to that face and counted once (eyes take priority over lips in an overlap). Other exclusions contain brows, nostrils, custom exclusions, and brushed artifacts, without double counting. Area Útil = Total − Eyes − Lips − Other exclusions; Applied + Gaps = Usable. Applied percentage = 100 × Applied / Usable, rounded to two decimal places (zero when Usable is zero).

All areas use the oriented analysis grid, capped at 1400 pixels on the longest side, and are reported in pixels². They are not calibrated physical skin areas. The report preview, clipboard text, and TXT download show the original image name, a blank line, and eight measurements: total, eyes, lips, other exclusions, usable, applied, unapplied, and applied percentage. The TXT filename replaces the original photo’s final extension with `.txt`. JSON and CSV keep the original image name and six core measurements: total, eyes, lips, usable, applied, and applied percentage. Pixel-area units are explicit. No image pixels, participant fields, timestamps, zone breakdowns, or technical settings are exported.

## Anatomy policy

The assessable mask includes visible cutaneous face skin. The ocular aperture/globe, vermilion-lip surface, brows, and nostril interiors are excluded through filled, editable contours. This preserves upper/lower eyelid skin, medial and lateral canthal skin, the cutaneous upper lip, and the philtrum. Reviewers can mark hair, facial hair, glasses, nostril lumen, glare, deep shadow, or other artifacts as excluded.

This follows the anatomical emphasis in published UV-sunscreen photography studies, which reported disproportionately missed eyelid and medial-canthal skin:

- [Pratt et al., PLOS ONE (2017)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0185297)
- [Lourenco et al., PLOS ONE (2019)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0212548)

## Reviewer contour editing

- The face boundary exposes 12 evenly spaced anchors. Each eye exposes 4 and the lips expose 5, avoiding overlapping pointer targets on small faces.
- Add point promotes the nearest currently hidden dense knot on the clicked visible-control arc. The face can expose up to 36 controls, each eye up to 16, and the lips up to 20 without inserting a new spline knot or altering the accepted region at promotion time.
- User-added controls can be removed with Delete/Backspace. Boundary undo/redo records promotion, demotion, and movement in the same geometry history.
- A direct drag moves the selected anchor by the requested displacement. Every other visible anchor remains bit-for-bit unchanged.
- Only hidden samples in the two adjacent anchor spans reconnect. Their displacement follows the quintic smoothstep `6u⁵ − 15u⁴ + 10u³`, parameterized by original arc length in pixel-isotropic coordinates. This gives zero first and second displacement derivatives at each fixed endpoint and no displacement overshoot.
- The displayed outline, structural mask, and topology validator use the same closed cardinal-Hermite sample path: 6 subdivisions per source segment and tension 0.25. Bounds, winding, self-intersection, edge stretch, and feature containment are checked against that exact sampled path.
- If a requested drag would make the path unsafe, a binary backoff scales only that drag vector. It never moves a different visible anchor.
- Forehead extension, global expand/contract, and smoothing remain separate, named, undoable actions. They are never applied implicitly after a direct drag.
- Manual contour edits preserve the original landmark-derived zone anchors and retained yaw/roll quality flags. Correcting an exclusion or outer boundary therefore cannot silently change unrelated zone anatomy or improve orientation quality metadata.
- Mask rasterization uses pixel-center scanline spans from the same sampled path. This keeps the reviewed display and analyzed region aligned while avoiding per-pixel polygon re-testing.

## Pixel review and glare policy

- The complete dark work area is the image viewport. The source image is aspect-fitted at 1× and can expand across the full viewport at 1×–8× focal zoom; pan bounds use the fitted image dimensions so blank space cannot be dragged over the image. Ctrl/Cmd + wheel or trackpad pinch is intercepted only while the pointer is inside that viewport, with visible zoom buttons and hand/Space panning as alternatives. Zoom changes only presentation; the analysis grid and exported dimensions remain unchanged.
- Brush diameter is specified in intrinsic analysis-image pixels from 1–96 px. A 1 px click changes exactly one eligible skin pixel. Continuous strokes use a line-segment capsule rasterizer, so fast diagonal movement cannot leave event-rate gaps.
- Covered, gap, and excluded overrides are reversible. Erase correction (Restore automatic in automatic mode) writes the local override back to `-1`, revealing the current mode’s base class instead of forcing a global reset.
- A conservative 3×3 cleanup changes only an isolated threshold pixel surrounded by at least seven opposite-class skin pixels. Connected findings are preserved.
- Exclude likely glare is an explicit reviewer action. It seeds only very bright automatic-gap pixels with a strong positive residual above a face-local mean, grows conservatively into adjacent bright elevated pixels, and writes `excluded`, never `covered`. The action is undoable and the reviewer can restore individual pixels.

A single reflected-UV frame cannot reliably distinguish bare or thinly protected bright skin from specular reflection. Therefore glare candidates must be treated as uncertain/excluded rather than inferred sunscreen coverage. Cross-polarized or multispectral acquisition is preferable when glare is extensive; see [Nishino et al., Skin Research and Technology (2019)](https://pmc.ncbi.nlm.nih.gov/articles/PMC6850140/).

## Model, reproducibility, and limitations

- Runtime: `@mediapipe/tasks-vision` 1.0.1, CPU delegate, IMAGE mode.
- Model: MediaPipe Face Landmarker float16 v1.
- Model SHA-256: `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`.
- Detection gates: face detection 0.42, face presence 0.42, tracking 0.50; these are engineering defaults and must be validated and preregistered for a study.
- Input cap: 1400 pixels on the longest side; all measurements use this analysis grid.
- A raw pass is attempted first; a contrast-stretched, geometry-preserving pass is used only after zero raw detections.

MediaPipe documents 478 3D landmarks, but its model is intended primarily for ordinary RGB selfie/AR use. UV imagery is a domain shift; detection success is not clinical validation. See the [official Face Landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) and [Face Mesh V2 model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Face%20Mesh%20V2.pdf).

The model does not provide one trustworthy global confidence value for display. Lume therefore exports deterministic geometry checks and reviewer state instead of inventing a confidence percentage.

## UV-coverage endpoint

The current single-image luminance segmentation is an interactive demonstrator, not a validated research endpoint. A study protocol should acquire registered clean-skin and post-application UV images under fixed camera, lens, spectrum, distance, exposure, and processing settings; calibrate each device/product combination using known application masses; and retain a continuous change score alongside any binary mask. Tinted and mineral products may not be consistently visible in reflected-UV photography. See [Horsham et al., JMIR Dermatology](https://pmc.ncbi.nlm.nih.gov/articles/PMC10501517/).

Outputs must be described as estimated detectable UV-absorbing product coverage—not SPF, UVA balance, or protection. FDA SPF/broad-spectrum claims require their specified effectiveness tests; this interface does not perform them. See the [FDA sunscreen effectiveness-testing guidance](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/labeling-and-effectiveness-testing-sunscreen-drug-products-over-counter-human-use-small-entity).

## Validation before research deployment

Use a participant-level held-out UV dataset spanning skin tones, devices, products, ages, facial hair, eyewear, pose, and realistic acquisition failures. Compare against blinded independent annotations with expert adjudication. Report landmark error normalized by interocular distance, mask Dice/IoU, boundary error, zone-wise coverage error, failure/manual-edit rate, test-retest repeatability, and stratified performance. Lock thresholds after a pilot and before final evaluation.

The application self-hosts model/WASM assets and applies a same-origin CSP. MediaPipe's official privacy notice states input remains on device but Tasks APIs may report performance/utilization metrics; the CSP is included to deny external runtime connections. Verify the production deployment's network log as part of release qualification: [official MediaPipe web privacy notice](https://github.com/google-ai-edge/mediapipe/tree/master/mediapipe/tasks/web/vision#privacy-notice).
