# Web app (`web/`)

A React single-page app (Vite, strict TypeScript) that talks to the services only through Kong.
It does not follow the services' Clean Architecture layers; it is organised by feature:

```text
web/src/
  app/          router, providers, layouts, guards, pages that combine features
  features/<name>/{api,components,model}/
  shared/       api client, session, ui primitives, lib
```

- **Import rule:** `app` imports anything, `features` import `shared` and their own folder,
  `shared` imports only `shared`. A page that needs two features composes them in `app/`.
  `npm run lint` enforces it (`web/scripts/boundaries.mjs`).
- **State:** data from an API lives in the query cache, never copied into component or global
  state; the session is the only global client state (toasts aside); everything else stays local.
- Import from the source module (no `index.ts` barrel files); keep feature code in its feature
  and move it to `shared/` only when a second feature needs it.
- **Checks:** in `web/`, `npm run lint` (oxlint + boundaries), `format:check` (prettier),
  `typecheck`, `test` (vitest), `build` and `check:bundle` (first-load JavaScript under
  180 kB gzip). `.github/workflows/web.yml` runs all of them on pull requests that touch `web/`.
- Tests follow the same rule as the services: few and high-value, next to the code.
- **End to end:** `scripts/run-web-e2e.sh` starts its own environment with `scripts/ticket-env.py`,
  seeds it through an admin it configures, runs the Playwright flow in `web/e2e/` and removes
  it (`E2E_KEEP_STACK=1` keeps it; `E2E_ENV=<env>` uses a ticket's environment and leaves it up).
- **Serving:** `npm run dev` proxies `/api` to Kong on `localhost:8000` (`API_PROXY_TARGET`
  overrides it). Compose builds `web/Dockerfile` (nginx) and Kong serves it on `/`, so the app
  and the API share one origin. Response headers, including the Content-Security-Policy, are in
  `web/nginx.conf.template`; a script from another origin or an inline script is blocked.
- **Admin screens:** tokens carry no role, so the app shows `/admin` to the ids in
  `WEB_ADMIN_USER_IDS`, served at runtime as `/config.json` (the dev server reads the same
  variable). The services stay the authority, each with its own list (`EVENT_ADMIN_USER_IDS`,
  `BOOKING_ADMIN_USER_IDS`, `PRODUCT_ADMIN_USER_IDS`, `USER_ADMIN_USER_IDS`,
  `ANALYTICS_ADMIN_USER_IDS`); every admin screen handles 403.
- **Keep `web-routes` matching on the path only.** Kong ranks a route with more match rules
  above a longer path, so adding `methods` to it would take requests from the API routes that
  match on the path alone.
