# AGENTS.md: System Intelligence web app

The front end of System Intelligence: **TypeScript + native Web Components (shadow DOM) + Vite**, with no UI framework. It talks to the API in `../service`. This file covers the whole `webapp/` project; the front-end library has its own detailed guide, `library/lib-fe/AGENTS.md`, which you must read before using or changing `lib-fe`.

## Stack and commands

TypeScript (ESM, strict), Vite, Vitest with jsdom, pnpm ≥ 11, Node ≥ 24. Runtime dependency: `lodash` only.

| Command | What it does |
| --- | --- |
| `pnpm dev` | typecheck, then the Vite dev server on port 5173 (exposed to the local network) |
| `pnpm typecheck` | `tsc --noEmit` (covers `src/` and `library/**`) |
| `pnpm test` / `pnpm test-watch` | typecheck, then Vitest in jsdom |
| `pnpm preview` | build and serve the build |
| `pnpm deploy-staging` / `deploy-production` | `vite build --mode <env>`, then `wrangler deploy --env <env>`. **Only when the user asks** |

## Hosting

Cloudflare **Workers Static Assets**, assets only: no Worker script, no Vite plugin. `wrangler.jsonc` serves `dist/` with SPA fallback to `index.html`. Workers `system-intelligence-webapp-staging` (`staging.system-intelligence.com`) and `-production` (`system-intelligence.com`), both custom domains. The Vite mode and `--env` must match. To try the built app on the Workers runtime: `pnpm exec wrangler dev --env staging --port <free port>` (8787 is the service's).

## Layout

```
index.html              page shell: <si-contents>, <si-header>, <section id="app">, <si-footer>
src/
  main.ts               app entry: creates the singletons, registers components, initial refresh request
  components/<name>/    one web component per folder: script.ts, doc.html, styles.css
  data/routes.ts        route table + aliases for the Navigator
  data/config.ts        domainRoot and apiRoot, from the VITE_ variables
  util/constants.ts     app name, component names, observable names
  styles/style.css      global styles
  vite-env.d.ts         typed import.meta.env
library/                git submodules (see below)
public/                 static assets (logo, icons, manifest.webmanifest)
src/sw/sw.js            service worker template (see PWA)
.env.development.local / .env.staging / .env.production   environment values. Never read, print or commit
```

## PWA

`public/manifest.webmanifest` and the app icons in `public/icons/` make the app installable. `src/sw/sw.js` is a caching-only service worker; the plugin in `vite.config.ts` writes it to `dist/sw.js` with the build files to precache (tests: `src/sw/sw.test.ts`). API calls and other origins are never cached. In builds, a new release takes over after all tabs are closed; under `pnpm dev` it caches nothing. A new folder in `public/` is not cached until `sw.js` handles it.

## The libraries (`library/`)

Separate git repositories added as submodules, imported through the `library/` alias (defined in `vite.config.ts` and `tsconfig.json`): `import { State } from "library/lib-fe/services/state"`. Never use deep relative paths into them.

| Folder | What belongs there | Read first |
| --- | --- | --- |
| `library/lib-fe` | Generic **front-end** code: Navigator (router + dialogs), State, Translator, styles registry, DPoP client, request helpers, base components, DOM helpers | `library/lib-fe/AGENTS.md` |
| `library/lib` | Environment-neutral code and types shared with the back end: `Logger`, UUID, string/date helpers, shared types | `library/lib/AGENTS.md` |
| `library/shared` | This product's code shared with the service (currently the API endpoint paths) | its `README.md` |

`lib` and `shared` are **the same repositories as `../service/library/lib` and `../service/library/shared`**, checked out separately. A change there is not visible to the other project until it is committed, pushed, pulled and the submodule pointer updated. Tell the user when a change needs that.

### Where new code goes

Check the libraries for an existing helper first (the logger, request helpers, `debounce`, date keys, ...). Then:

1. **Specific to System Intelligence** (its pages, copy, domain logic, the components in `src/components/`): stays in `src/`.
2. **Needed by both front end and back end, no DOM and no Node APIs** (types, validation shapes, pure helpers): `library/lib`.
3. **Generic front-end code that another web app would want** (a reusable component, DOM helper, service): `library/lib-fe`. Keep it free of product names, routes and URLs.
4. **API paths or contracts shared with the service and specific to this product:** `library/shared`. Never write an endpoint path as a string literal in the app; import it from `library/shared/data/endpoints`.

When you add to a library, follow its `AGENTS.md` (generic only, no app-specific behaviour, tests beside the code) and update that file in the same change. Commit inside the library first, then update the pointer here. Do not commit unless the user asks. A change to a shared contract (`lib/types/*`, `shared` paths, token formats) must be made together with the service (`../service`).

## Conventions

**Components** (`src/components/<name>/`): a custom element with a shadow root, following the existing ones (`login-form` is the reference).
- Files: `script.ts` (the class, and `customElements.define`), `doc.html` (markup, imported with `?raw`), `styles.css` (imported with `?inline`). Import `library/lib-fe/styles/reset.css` into every component's styles.
- Tag names are in the `si-` family (`si-header`, `si-dashboard`, ...). Declare the name as a constant (in `util/constants.ts` or at the top of the file) and use it in `customElements.define`.
- Import the component's `script.ts` in `src/main.ts` to register it; a route's `content` is the tag name.
- Use `Logger.getInstance()` instead of `console.*`. Get `State` and `Translator` with `getInstance`; do not construct them.
- Always pair setup with teardown: unsubscribe from `State`, cancel `whenAvailable` callbacks and unregister translations in `disconnectedCallback`.
- Attributes are strings: parse JSON attributes in getters, and add to `observedAttributes` anything you react to.
- Text shown to users goes through the `Translator` (translations keyed by element id and the component's `i18n` attribute), not hard-coded in one language.
- No frameworks, no inline event handlers in HTML, and no `innerHTML` with untrusted data (use `textContent` or DOM APIs).

**Routing:** add pages to `src/data/routes.ts` (`content` = component tag, plus `title`, `description`, `pathType`) and keep a `404` route. Navigate with the Navigator (`emitNavigationEvent` from inside components), not by setting `location`.

**State:** shared values are Observables in `State`, with names defined in `util/constants.ts` (`OBSERVABLE_USER`, `OBSERVABLE_ACCESS_TOKEN`). Update them with `updateObservable`; mutating an object you got back does nothing. Values must be structured-cloneable.

**Talking to the API:**
- Build URLs as `apiRoot + path`, with paths from `library/shared/data/endpoints`.
- Use `requestPost(url, body, withAuth)` / the helpers in `library/lib-fe/util/Requests`. With `withAuth = true` they sign a **DPoP** proof (key kept non-extractable in IndexedDB), handle the server nonce challenge, and send the refresh cookie; do not hand-roll `fetch` calls with tokens.
- Response and request shapes come from the shared types (`library/lib/types/user`, `library/lib/types/authentication`). Do not redefine them locally.
- The app logs in as the `web` client type: the refresh token arrives as an `HttpOnly` cookie, never in the response body, and the access token is kept in the `OBSERVABLE_ACCESS_TOKEN` observable (memory only). Do **not** store tokens in `localStorage`, `sessionStorage` or cookies you can read from script, and never log them.
- On start `main.ts` tries a refresh request to restore a session; failures are expected when nobody is signed in.

**Configuration:** `VITE_DOMAIN_ROOT` and `VITE_SERVER_URL` come from the `.env.*` file of the Vite mode, are typed in `src/vite-env.d.ts`, and are read only in `src/data/config.ts`, which exports `domainRoot` and `apiRoot` and throws if one is missing. Import from there, not from `import.meta.env`. Local values go in `.env.development.local` (not `.env.local`, which Vite also loads for staging and production builds). Anything starting with `VITE_` is public in the built bundle: **never put a secret in it**.

**Style:** two-space indentation, named exports, and TypeScript strict mode. Keep global styles in `src/styles/style.css`, component styles inside the component.

## Testing

Vitest runs in jsdom with globals enabled (`vitest.config.ts`). The tests in `src/` are `sw/sw.test.ts` and `data/config.test.ts`; the others are in `lib-fe` (`navigator`, `state`, `mkEditor`, `timings`). When you add logic, add a `<name>.test.ts` beside it, covering the normal and failure paths. Prefer testing logic (services, helpers, request handling) over markup. Do not weaken or delete a failing test to make it pass: report it. Run `pnpm test` (which typechecks first) before finishing.

## Known debt

- `src/contact.ts` only imports the stylesheet; its purpose is unclear.
- Apart from the service worker, the app has no tests of its own (see Testing).

## Rules for agents

- **Ignore commented-out code.** Never delete, restore, "clean up" or flag it as debt. It is there for a reason the author has not written down. Leave it exactly as it is.
- **Keep this file current.** After working in this project, update this AGENTS.md if you learned something it gets wrong or lacks: a new area, component convention, command, or a resolved or newly found piece of debt. Keep it short and factual. Likewise update the `AGENTS.md` of any library you changed.
- Never read, print, log or commit `.env*` files or tokens. Do not run production builds or deploy commands unless the user asks.
- Read the relevant library `AGENTS.md` before editing a library, and prefer adding to a library over duplicating generic logic in `src/` when the placement test says it is generic.
