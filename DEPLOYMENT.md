# Deployment

Lume UV is a static Vite application. Image analysis, MediaPipe inference, manual corrections, and report generation run in the visitor's browser. There is no application server, database, or required environment variable.

## Before deploying

Use a current Node.js release and verify the exact production output:

```bash
npm ci
npm test
npm run build
npm run preview
```

Open the preview URL printed by Vite. The deployable directory is `dist/`; do not publish the repository root.

## Recommended: Vercel from the private GitHub repository

1. In Vercel, choose **Add New → Project** and connect GitHub if it is not connected already.
2. Give the Vercel GitHub integration access to the private `uv-sunscreen-coverage-analyzer` repository.
3. Import the repository. The committed `vercel.json` supplies these settings:
   - Framework preset: **Vite**
   - Install command: `npm ci`
   - Build command: `npm run build`
   - Output directory: `dist`
4. No environment variables are required.
5. Select **Deploy**. After the first deployment, pushes to the production branch create new production deployments; other branches and pull requests create previews according to the Vercel project settings.

Vercel's official references cover [Vite deployments](https://vercel.com/docs/frameworks/frontend/vite), [Git-connected deployments](https://vercel.com/docs/git), and [build/output settings](https://vercel.com/docs/builds/configure-a-build).

### Optional CLI deployment

From the repository root:

```bash
npx vercel
npx vercel --prod
```

The first command links the local folder and creates a preview. The second promotes a production deployment. The generated `.vercel/` directory is intentionally ignored by Git.

## Any static host

Build the project and upload the contents of `dist/` as the site root:

```bash
npm ci
npm run build
```

The host must:

- serve the application over HTTPS;
- preserve the `/models/face_landmarker.task` and `/wasm/*` files copied from `public/`;
- serve `.wasm` files as `application/wasm`;
- keep the model, WASM runtime, scripts, and images on the same origin; and
- avoid injecting remote scripts that conflict with the application's restrictive Content Security Policy.

The current app has no client-side URL routes, so a catch-all rewrite is not required. If routing is introduced later, configure unknown application routes to return `index.html` without rewriting real files under `/models`, `/wasm`, or `/assets`.

## Post-deployment check

1. Open the deployed homepage and switch between English and Portuguese.
2. Run the bundled sample and confirm that boundary review appears before any metric is accepted.
3. Upload a local JPG, PNG, or WebP and confirm that the browser's Network panel shows no image upload request.
4. Confirm successful `200` responses for `/models/face_landmarker.task`, `/wasm/vision_wasm_internal.js`, and `/wasm/vision_wasm_internal.wasm`.
5. Confirm zoom, boundary editing, a 1 px correction, Undo, and JSON/CSV export.
6. Test on a WebGL-capable desktop browser; if MediaPipe cannot initialize, the app should visibly enter its manual review fallback rather than silently score a guessed face.

## Privacy note

Static hosting delivers the application files, but the selected UV photograph stays in browser memory and is not sent to an application backend. Review analytics, session-replay, error-reporting, or third-party scripts carefully before adding them: those services can change the privacy properties described in the interface.
