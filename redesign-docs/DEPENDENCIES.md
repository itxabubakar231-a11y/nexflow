# Dependency and attribution record

## Phase 5 change

No frontend or backend dependency changed. The workflow diagram uses React, TypeScript, Lucide, SVG, existing CSS tokens, ResizeObserver and native dialogs. The editor uses the existing typed services. The prior license notices and attribution remain applicable.

Node 24 runs both model suites without a transpiler dependency. Local QA used Python 3.12, pytest, Playwright 1.62.0 and a separate Chromium 158.0.8127.0, with Pillow for screenshot comparisons. FFmpeg encoded actual browser frames and timed captions. These are verification tools outside the application.

## Phase 4 change

No dependency, manifest, lockfile, model or server requirement changed. The lazy route uses React buttons, Lucide icons, SVG, CSS, ResizeObserver, Pointer Events and AbortController. The six-neighbor limit permits deterministic placement. No React Flow, WebGL, additional font or animation library is required. The existing third-party notices still apply.

The model tests use Node 24's native TypeScript support. Local verification used Python Playwright 1.62.0 with a separate Chromium 158.0.8127.0 executable supplied by `@sparticuz/chromium` 158.0.1. Capture and encoding used browser screencast frames and FFmpeg. These tools are outside the application. The frozen case is synthetic and exported from the existing MIT-licensed Flask testing infrastructure.

## Phase 3 change

No package, lockfile, runtime, SDK, model or backend requirement changed from Phase 2. The new view uses React, Lucide, existing CSS variables, native dialog, SVG, the Clipboard API and AbortController. The restricted text formatter is implemented locally. The test fixture is derived from the existing MIT repository. Playwright and FFmpeg were used outside the application for testing and capture.

## Phase 2 change

The only added frontend dependency is `@fontsource-variable/newsreader`, declared as ^5.3.1 and locked at 5.3.1. Its Latin upright and italic variable WOFF2 files are loaded by the auth route. No frontend framework, auth SDK, animation library, icon set or chart library was replaced. No additional runtime package was added to Flask by this frontend work. Upstream 8ecbb23 added PyJWT and cryptography to `backend/requirements.txt`.

## Direct frontend dependencies

Versions and license identifiers below come from the installed package metadata and lockfile. See `frontend/package-lock.json` for the complete resolved tree. `Review/Third-party-notices.txt` preserves available notices from installed production packages, including both fonts and Lucide’s icon credits.

| Package | Locked | Purpose | License |
|---|---|---|---|
| [@fontsource-variable/geist](https://www.npmjs.com/package/@fontsource-variable/geist) | 5.3.1 | UI type | OFL-1.1 |
| [@fontsource-variable/newsreader](https://www.npmjs.com/package/@fontsource-variable/newsreader) | 5.3.1 | Editorial auth type | OFL-1.1 |
| [@supabase/supabase-js](https://www.npmjs.com/package/@supabase/supabase-js) | 2.120.0 | Account and session SDK | MIT |
| [lucide-react](https://www.npmjs.com/package/lucide-react) | 1.91.0 | Outline icons | ISC |
| [motion](https://www.npmjs.com/package/motion) | 15.0.2 | Drawer and rail transitions | MIT |
| [react](https://www.npmjs.com/package/react) | 19.3.1 | Rendering | MIT |
| [react-dom](https://www.npmjs.com/package/react-dom) | 19.3.1 | DOM mounting | MIT |
| [react-is](https://www.npmjs.com/package/react-is) | 19.3.1 | React compatibility helpers | MIT |
| [recharts](https://www.npmjs.com/package/recharts) | 3.11.3 | Chart components | MIT |
| [@tailwindcss/vite](https://www.npmjs.com/package/@tailwindcss/vite) | 4.3.5 | Vite integration | MIT |
| [@types/react](https://www.npmjs.com/package/@types/react) | 19.3.3 | React typing | MIT |
| [@types/react-dom](https://www.npmjs.com/package/@types/react-dom) | 19.3.0 | DOM typing | MIT |
| [@vitejs/plugin-react](https://www.npmjs.com/package/@vitejs/plugin-react) | 5.2.0 | JSX transformation | MIT |
| [tailwindcss](https://www.npmjs.com/package/tailwindcss) | 4.3.5 | Utility CSS | MIT |
| [typescript](https://www.npmjs.com/package/typescript) | 5.9.3 | Static checking | Apache-2.0 |
| [vite](https://www.npmjs.com/package/vite) | 7.3.8 | Build and dev server | MIT |

## Backend, data and development

- The Flask REST application uses Flask-CORS, python-dotenv, PyJWT and cryptography. Gunicorn is listed for serving and pytest for tests. Exact accepted ranges are in `backend/requirements.txt`. The server uses Supabase PostgreSQL, Supabase Auth and an optional Groq inference service. Supabase Storage is planned for Documents.
- The default Groq model identifier is `openai/gpt-oss-120b`. The backend can override it through `GROQ_MODEL`. No model weights or third-party datasets are bundled. Dashboard examples are synthetic. No live model response was produced for the review.
- External QA used Python Playwright, Chromium and local fixtures. Prettier was used for source formatting. These are separate from app runtime installation.
- The supplied visual reference is for review. The new auth illustration is original SVG geometry drawn in React. ChatGPT/Codex assisted with implementation, browser tests and documentation. See [contribution details](../HACKATHON_COMPLIANCE.md).
