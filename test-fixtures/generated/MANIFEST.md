# Synthetic UV stress fixtures

Generated on 2026-08-30 with the built-in OpenAI image generator for functional stress testing of Lume UV. These fictional portraits are **not clinical data, demographic benchmarks, or segmentation ground truth**. They exercise landmark stability and the review workflow across varied appearance, coverage patterns, hairlines, age, facial hair, and mild pose.

All files are 1122 × 1402 RGB PNGs. The source generator outputs remain in the Codex generated-images directory; the copies in this folder are the project fixtures.

## Browser-run observations

Each image was uploaded through the visible app workflow at `http://localhost:4173/`. The local MediaPipe model returned a 478-point face for all five images without manual fallback. Metrics below use sensitivity 58 and the initially detected, reviewer-confirmed boundary; they are functional outputs, not expected truth labels.

| Fixture | Intended stress | Auto face | Forehead ratio | Coverage | Forehead | Nose | Left cheek | Right cheek + chin |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `uv-stress-01-light-freckled-hairline-gaps.png` | freckles, hairline misses, cheek streaks | yes | 0.451 | 69% | 44% | 57% | 86% | 80% |
| `uv-stress-02-medium-brown-asymmetric-gap.png` | asymmetric coverage, high forehead | yes | 0.470 | 66% | 73% | 37% | 49% | 91% |
| `uv-stress-03-deep-skin-even-coverage.png` | deep skin tone, subtle temple/chin gaps | yes | 0.431 | 71% | 43% | 73% | 76% | 83% |
| `uv-stress-04-older-slight-yaw.png` | older face, wrinkles, 10° yaw, patchiness | yes | 0.396 | 57% | 42% | 28% | 66% | 68% |
| `uv-stress-05-beard-receding-hairline.png` | facial hair and receding hairline | yes | 0.416 | 63% | 52% | 73% | 52% | 75% |

The generated cases exposed a consistent shallow-forehead tendency in UV-style portraits (ratio 0.396–0.470). One 8%-of-face-height **Extend forehead** action moved the beard fixture from 0.416 to 0.529 without changing the jaw or feature exclusions. The app intentionally requires reviewer confirmation instead of silently applying an anatomy prior.

## Exact generation prompts

### 01 — light/freckled

> Create a synthetic scientific test fixture for a browser-based sunscreen coverage analyzer. Asset type: one realistic reflected-UV-style monochrome facial portrait, 4:5 vertical framing, single fictional adult subject with light freckled skin and auburn hair pulled fully away from the face. Straight-on head and shoulders, neutral expression, eyes open, mouth closed, even diffuse clinical lighting, plain mid-gray background, full forehead/hairline/chin visible. Sunscreen absorption should appear as a soft charcoal-gray layer across most facial skin, never pitch black, with realistic lighter missed areas along the upper hairline, one temple, the sides of the nose, and a few narrow streaks on one cheek. Facial features and skin texture must remain clearly readable for landmark detection. No split screen, no text, no labels, no borders, no watermark, no glasses, no hands, no jewelry, no product container, no theatrical mask.

### 02 — medium-brown/asymmetric

> Create a synthetic scientific test fixture for a browser-based sunscreen coverage analyzer. Asset type: one photorealistic reflected-UV-style grayscale portrait, 4:5 vertical, a single fictional young adult with medium-brown South Asian skin and long dark hair pulled completely back. Centered frontal head and shoulders, high visible forehead, neutral expression, eyes open, lips closed, plain mid-gray background, controlled soft clinical illumination. Show deliberately uneven sunscreen absorption as medium-dark charcoal coverage on the forehead and right cheek, with a broad lighter uncovered patch on the left cheek, lighter nose bridge and a thin missing band near the hairline. Keep brows, eyelids, nostrils, lips, jawline and natural skin detail clearly visible; sunscreen must not look like an opaque cosmetic mask. No text, no split view, no watermark, no glasses, no earrings, no hands, no props.

### 03 — deep skin/even coverage

> Create a synthetic scientific research image: a single realistic reflected-UV-style monochrome portrait in 4:5 vertical framing of a fictional adult with deep dark skin and short tightly coiled hair, centered straight-on with full face, ears, hairline and chin visible. Neutral expression, eyes open, mouth closed, even diffuse gray studio background and clinical lighting. Show mostly even sunscreen absorption as a translucent dark-gray UV layer while leaving subtle lighter gaps at both temples, under the lower lip, and a small crescent near the jaw. Preserve clear eyes, eyebrows, nose, lips, pores and face silhouette for facial landmark testing; avoid solid black areas or mask-like hard edges. No split screen, text, annotations, border, watermark, glasses, jewelry, hands or product.

### 04 — older/slight yaw

> Create a synthetic scientific test fixture for UV sunscreen coverage analysis. One photorealistic reflected-UV-style grayscale portrait, vertical 4:5, single fictional older East Asian adult with light-medium skin and short gray hair swept away from the forehead. The head is turned only about 10 degrees to camera-left but both eyes and the full jaw remain visible; calm neutral expression, eyes open, lips closed, head and shoulders, even diffuse clinical light, plain medium-gray background. Show patchy medium-dark sunscreen absorption with thin lighter streaks across the forehead, an uncovered area beside the nose, and irregular lighter gaps around the right cheek and chin. Retain facial texture, wrinkles, eyelids, nose and lip definition for landmark detection; no opaque black mask. No text, no split image, no watermark, no glasses, no jewelry, no hands or props.

### 05 — beard/receding hairline

> Create a synthetic scientific research fixture for a sunscreen coverage analyzer. One realistic reflected-UV-style monochrome head-and-shoulders portrait, 4:5 vertical, single fictional middle-aged adult with warm medium-dark brown skin, a close-cropped haircut with a slightly receding hairline, and a short neatly trimmed beard and moustache. Centered frontal pose, eyes open, neutral closed mouth, full forehead, cheeks and chin visible, plain gray background, flat diffuse clinical lighting. Show partial sunscreen absorption as a soft dark-charcoal region over the central forehead, nose and upper cheeks, with lighter uncovered sideburn areas, irregular gaps around the beard line, and one uncovered temple. Keep facial anatomy legible and boundaries realistic; sunscreen is translucent in UV appearance, not theatrical paint. No text, split screen, watermark, glasses, hat, hands, jewelry or props.
