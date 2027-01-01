<h1 align="center">kineticflux-web</h1>

<p align="center">
  Web app for the Kinetic Flux iPaaS — a visual flow canvas, run inspection, connectors, and organization admin.
</p>

<p align="center">
  <a href="https://github.com/redbricksoftware/kineticflux-web/blob/main/package.json"><img src="https://img.shields.io/github/package-json/v/redbricksoftware/kineticflux-web?color=0ea5e9&label=version" alt="Version" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Elastic%202.0-22c55e" alt="License: Elastic License 2.0" /></a>
  <a href="https://github.com/redbricksoftware/kineticflux-web/actions/workflows/ci.yml"><img src="https://github.com/redbricksoftware/kineticflux-web/actions/workflows/ci.yml/badge.svg?branch=main" alt="Build Status" /></a>
  <a href="https://github.com/sponsors/redbricksoftware"><img src="https://img.shields.io/badge/Sponsor-GitHub%20Sponsors-ea4aaa?logo=githubsponsors&logoColor=white" alt="Sponsor RedBrick Software" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" alt="TypeScript 6" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/TanStack%20Query-5-FF4154?logo=reactquery&logoColor=white" alt="TanStack Query 5" />
  <img src="https://img.shields.io/badge/Canvas-React%20Flow-FF0072" alt="React Flow canvas" />
</p>

<p align="center">
  <a href="#setup">Setup</a> ·
  <a href="#scripts">Scripts</a> ·
  <a href="#configuration">Configuration</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#license">License</a>
</p>

## Setup

Requires Node.js and access to the `@kineticflux` and `@redbricksoftware` packages, which install from GitHub.

```bash
npm ci
cp .env.example .env
npm run dev
```

The app talks to the Kinetic Flux backend (`svc`, `http://localhost:3000` by default). Set `VITE_USE_MOCKS=true` to
run against mocked API responses (MSW) instead.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Typecheck and build for production |
| `npm run preview` | Serve the production build locally |
| `npm run typecheck` | Typecheck only |
| `npm run lint` | Run ESLint |
| `npm test` | Run the Vitest suite |
| `npm run e2e` | Run the mocked Playwright suite |

## Configuration

See [`.env.example`](./.env.example) for every variable.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Backend API origin |
| `VITE_USE_MOCKS` | Use mocked API responses |
| `VITE_SSE_GATEWAY_URL` | Live run events origin; falls back to `VITE_API_BASE_URL` |
| `VITE_API_TIMEOUT_MS` | Request timeout for the app's API clients (default 20000) |

A production build refuses a live-events origin that is not `https://`, because bearer tokens are sent to it.

## Testing

- **Unit and component:** `npm test` (Vitest, jsdom, MSW).
- **End to end, mocked:** `npm run e2e` (Playwright, no backend needed).
- **End to end, real services:** `npm run e2e:real` starts its own copy of everything and removes it afterwards. `e2e/real/run.sh` says what it needs.

## Contributing

Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

[Elastic License 2.0](./LICENSE) © Red Brick Software. You can use, modify, and self-host this software, but you may
not offer it to third parties as a hosted or managed service.

The bundled Inter and JetBrains Mono fonts are under the SIL Open Font License 1.1; see
[`public/manual/assets/fonts`](./public/manual/assets/fonts).
