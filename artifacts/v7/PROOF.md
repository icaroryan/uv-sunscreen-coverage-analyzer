# Lume UV v7 — logo and favicon proof

This proof set documents the new visual identity across the browser, desktop homepage, and mobile homepage.

## Deliverables

- `screenshots/01-logo-desktop-en.png` — live desktop homepage with the new header mark.
- `screenshots/02-logo-mobile-en.png` — live 390 × 844 responsive homepage.
- `screenshots/03-video-proof-sheet.png` — inspected frames from the demo video.
- `video/lume-uv-logo-demo-v7.mp4` — 8.5-second H.264 demo, 1280 × 720 at 30 fps.
- Video SHA-256: `13bfcb1743468d9716a0a0a8f23a5f0e1ff81bdf3b75c400e0e9a2e8b5679818`.

## Brand system

- The mark combines a facial aperture, a mint coverage half, an untreated ink half, and an amber UV light.
- `public/lume-mark.svg` is the single scalable source used by every in-app brand lockup and modern SVG favicons.
- PNG variants cover 32 px favicons, 180 px Apple touch icons, and 192/512 px installable-app icons.
- `public/favicon.ico` provides 16, 32, and 48 px legacy browser fallbacks.
- `public/site.webmanifest` carries the app name, colors, and installable icons.

## Verification

- All favicon, touch-icon, and manifest endpoints returned HTTP 200 in the live local app.
- Browser inspection found all four icon link relations and both homepage logo instances.
- Desktop and mobile screenshots were visually inspected.
- `npm test -- --run`: 45/45 tests passed.
- `npm run build`: TypeScript and Vite production build passed.
- `git diff --check`: passed.
