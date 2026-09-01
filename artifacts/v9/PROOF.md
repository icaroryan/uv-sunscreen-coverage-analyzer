# Lume UV v9 — browser-translation crash fix

This proof set documents the fix for the production `insertBefore` `NotFoundError` caused when page translators or browser extensions replace React-owned DOM nodes.

## Deliverables

- `screenshots/01-portuguese-persists-after-reload.png` — the native Portuguese homepage after a full reload.
- `screenshots/02-protected-portuguese-workspace.png` — the Portuguese sample successfully reaches the contour editor.
- `screenshots/03-video-proof-sheet.png` — two inspected demo-video frames.
- `video/lume-uv-translation-recovery-demo-v9.mp4` — 8.5-second H.264 demo, 1280 × 720 at 30 fps.
- Video SHA-256: `792f86e0073a67ccf23ff35966970c131f15b4eeb6ccab48bb0e24a130a57382`.

## Fix

- The HTML document and React root now opt out of external translation using `translate="no"`, the `notranslate` class, and Google's `notranslate` metadata.
- Lume continues to provide its own complete English and Portuguese dictionaries.
- The selected in-app language is stored locally, restored after reload, and synchronized with the document `lang` attribute.
- The fatal boundary recognizes English and Portuguese `insertBefore`/`removeChild` `NotFoundError` messages as external DOM mutation failures.
- If another extension ignores the opt-out, the fallback names the likely cause, recommends disabling page translation, includes that classification in copied diagnostics, and offers a clearly labelled reload action.

## Verification

- Live DOM inspection confirmed `translate="no"` and `notranslate` on the document, `translate="no"` on the root, and the Google opt-out metadata.
- Portuguese was selected, the page was fully reloaded, and Portuguese remained active with `lang="pt-BR"`.
- The complete Portuguese sample-processing transition reached the editor with 37 contour handles and no fatal dialog.
- `npm test -- --run`: 48/48 tests passed across four files, including the exact English and Portuguese production messages.
- `npm run build`: TypeScript and Vite production build passed.
- `git diff --check`: passed.
