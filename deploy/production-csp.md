# Production Content-Security-Policy (WEB-SEC-008)

**Machine-readable policy:** [`response-headers-policy.json`](./response-headers-policy.json)
**Guard test:** `src/__tests__/deploy/productionCsp.test.ts` (runs in `npm test` / CI)

## Why this exists

The app keeps the access token in JS heap (`src/auth/authStore.ts`) instead of
`localStorage`, and that design explicitly names an edge CSP as one of its
layered XSS mitigations. Before this file, the only CSP in the repo was the
Vite **dev-server** header in `vite.config.ts` — which does not apply to the
built static output and permits `script-src 'unsafe-inline'`. This directory
is the committed, reviewable, test-guarded definition of the **production**
policy so the control is verifiable in-repo, not a vague "deploy concern"
(finding WEB-SEC-008, 2026-07-01 full review).

## Why NOT a `<meta http-equiv>` tag

A strict runtime `<meta>` CSP in `index.html` is deliberately avoided:

- `frame-ancestors`, `report-uri`/`report-to`, and `sandbox` are **ignored**
  in meta CSPs — the clickjacking directive would silently not apply.
- Catalyst/xyflow/React set inline `style` attributes; the meta tag applies
  before any header-level relaxation, so a strict meta policy breaks the
  canvas and Catalyst UI with no per-environment escape hatch.
- The header belongs to the delivery layer (CloudFront), where it covers
  every response — including error pages and the SPA fallback — not just
  documents that happen to include the tag.

## How it is applied (S3 + CloudFront)

The web app deploys like the marketing site (`meta/docs/site-design-handoff/DEPLOYMENT_AWS.md`):
private S3 bucket behind CloudFront with OAC. Security headers are attached
via a CloudFront **response headers policy** on the default cache behavior:

```sh
# create (once)
aws cloudfront create-response-headers-policy \
  --cli-input-json file://deploy/response-headers-policy.json

# update (on change): fetch current ETag, then
aws cloudfront update-response-headers-policy \
  --id <policy-id> --if-match <etag> \
  --cli-input-json file://deploy/response-headers-policy.json
```

Then set `ResponseHeadersPolicyId` on the distribution's default behavior.
If the deploy is later expressed in IaC (CDK/Terraform), that IaC MUST source
its directives from this file — this artifact stays the in-repo source of
truth, and the guard test keeps it from regressing.

## The policy, directive by directive

| Directive | Value | Rationale |
|---|---|---|
| `default-src` | `'self'` | Deny-by-default fallback for anything not listed. |
| `script-src` | `'self'` | **The load-bearing directive for the heap-token model.** The Vite production build emits only external `type="module"` chunks — no inline scripts — so `'self'` works without nonces/hashes. No `'unsafe-inline'`, no `'unsafe-eval'`: injected inline `<script>` or `eval` payloads are blocked, which is the CSP layer the authStore design depends on. |
| `style-src` | `'self' 'unsafe-inline' https://fonts.googleapis.com` | Catalyst, xyflow (node positioning transforms), and React components set inline `style` attributes; blocking them breaks the canvas. `'unsafe-inline'` at style level does not enable script execution and is the accepted SPA trade-off. Google Fonts stylesheet is loaded from `index.html`. |
| `font-src` | `'self' https://fonts.gstatic.com` | Google Fonts binary files (IBM Plex Sans, Inter). |
| `img-src` | `'self' data: blob:` | Component/connector icons, data-URI icons, blob previews. |
| `connect-src` | `'self' https://api.kineticflux.com https://sse.kineticflux.com` | XHR/fetch/EventSource targets: the svc REST API (`VITE_API_BASE_URL`) and the SSE gateway (`VITE_SSE_GATEWAY_URL`). **Substitute the real deployed origins.** If svc/sse are reverse-proxied through the same CloudFront distribution (relative `VITE_API_BASE_URL`), `'self'` alone suffices — still keep the directive explicit. |
| `frame-src` | `'none'` | The app embeds no iframes. |
| `frame-ancestors` | `'none'` | Clickjacking: nothing may embed the app. Paired with `X-Frame-Options: DENY` for legacy UAs. |
| `object-src` | `'none'` | No plugins; also closes Flash-era script vectors. |
| `base-uri` | `'self'` | Blocks `<base>`-tag injection redirecting relative script URLs. |
| `form-action` | `'self'` | No native form posts leave the origin (complements the sameSite=strict refresh cookie). |
| `worker-src` | `'self'` | No prod workers today (MSW is dev/mock-only); `'self'` allows a future same-origin worker without a policy change. |
| `manifest-src` | `'self'` | PWA manifest, if ever added. |
| `upgrade-insecure-requests` | — | Belt-and-braces; CloudFront is HTTPS-only anyway. |

Also in the policy (non-CSP): `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin` (also
a meta tag in `index.html`: the address of the password page holds the code of
the mail, which must not reach the web host's logs as a referrer), HSTS 2y + includeSubdomains (preload off
until the apex commits to it).

## Dev vs prod

The Vite dev server keeps its own, looser policy in `vite.config.ts`
(`server.headers`): `script-src` needs `'unsafe-inline'` for HMR, and
`connect-src` allows `ws:` + localhost origins. That header exists for
dev/prod parity of the *shape* of the policy; **this** file is the policy
that must actually be emitted in front of the built output.

## Change discipline

- Any change here must keep `script-src` free of `'unsafe-inline'` /
  `'unsafe-eval'` — the guard test fails otherwise. If a future dependency
  genuinely needs `'wasm-unsafe-eval'`, add exactly that (not
  `'unsafe-eval'`) and document why.
- Adding a new external origin (fonts, telemetry, API host) means updating
  the JSON **and** the table above in the same commit.
- If this file moves, update the pointers in `src/auth/authStore.ts` and
  `vite.config.ts` — the guard test asserts the authStore cross-reference.
