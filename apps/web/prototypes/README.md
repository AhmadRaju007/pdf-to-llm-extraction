# UI prototypes (throwaway)

This folder holds the harness for comparing UI design options. Each option (A, B, C) is a React entry
that reuses the real app components from `src/`, runs against a mock API, and is packaged as a
self-contained page that can be published as a claude.ai Artifact. **Delete this whole folder after the
product owner picks one**; nothing outside it (except one `.gitignore` line) depends on it.

`baseline/` is a smoke option that renders the current app, to test the harness.

## Layout

    prototypes/
      <option>/            app.html, main.tsx, meta.json, note.html, optional theme.css
      shared/              mock-api.ts, frame.ts, ProtoShell.tsx, outer.template.html
      scripts/             inline.mjs, outer.mjs
      vite.config.ts  build.sh  check.py  tsconfig.json
      dist/<option>/       build output (git-ignored): index.html + app.html

An option folder needs: `app.html` (a full HTML document with a `<script type="module" src="./main.tsx">`
and a `<div id="root">`), `main.tsx` (renders `ProtoShell` with the option's routes and theme id),
`meta.json` (`{id, name, title, oneLine}`, `title` is 2 to 4 words), `note.html` (an HTML fragment: the
idea, what it is good at, what it is bad at; use one `<div>` per column), and optionally `theme.css`
(same format as `src/themes/*.css`; if missing, `src/themes/neutral.css` fills the token table).

## Build and check

From the repo root:

    bash apps/web/prototypes/build.sh <option>
    ~/.cache/lomi-ui-e2e/venv/bin/python apps/web/prototypes/check.py <option>
    pnpm --filter @lomi/web exec tsc -p prototypes/tsconfig.json --noEmit

`build.sh` runs `vite build` (env `PROTO_OPTION`), then `scripts/inline.mjs` (inlines every script,
stylesheet and font into `dist/<option>/app.html` and fails if anything external remains), then
`scripts/outer.mjs` (writes `dist/<option>/index.html`). It prints both sizes; over 4 MB warns, over
16 MB fails.

`check.py` serves `dist/<option>/`, opens the outer page at 1280x900 and 400x860, light and dark,
clicks through screen sizes, the mode toggle and every scene, and writes screenshots to
`docs/ui/prototypes/<option>/`. It exits 1 on any console or page error (outer page or frame), any
mock-API "route not found" warning, or horizontal page scroll at 400 px.

The Vite root is `apps/web` (not this folder) because Tailwind scans the project root for class names
and must see `src/`. Because of that, Tailwind also sees the other options' files, so an option's CSS can
contain a few unused utilities from its siblings.

## Mock API (`shared/mock-api.ts`)

`installMockApi()` wraps `window.fetch`. Requests to `https://mock.lomi.invalid` (the build sets
`VITE_API_URL` to it) are answered from `e2e/fixtures/*.json` with in-memory state; everything else
passes through. A reload (or the `reset` message) restores the fixtures.

- `GET /documents`, `GET /documents/:id[?version=N]` (no `version` = current; if N is the current
  version the current detail is returned, otherwise the stored older detail).
- `POST /values/:id/review` updates state, review, the detail summary and the list `needsReview`;
  answers `version_not_current` and `correction_value_required` like the real API. 350 ms delay.
- `POST /documents/:id/retry` (failed current version only): queued, extracting after 2 s, extracted
  after 5 s with the lease values.
- `POST /documents` (multipart) and `POST /documents/:id/versions`: queued, extracting, extracted on the
  same timeline; the invoice gets the invoice v2 values on a new version.
- Anything else: 404 `route_not_found` and a `console.warn` (`check.py` fails on it).

## postMessage protocol (`shared/frame.ts`)

Both sides accept only messages from the expected window with the same origin.

| Direction | Message | Effect |
| --- | --- | --- |
| outer -> frame | `{type:'mode', mode:'light'\|'dark'}` | toggles `dark` on `<html>`, sets `color-scheme`, syncs next-themes |
| outer -> frame | `{type:'navigate', path}` | calls the navigate function `ProtoShell` registered |
| outer -> frame | `{type:'scene', name}` | dispatches `window` event `proto:scene` (`detail` = name) |
| outer -> frame | `{type:'reset'}` | resets the mock API and refetches (sent before `approve-toast`) |
| frame -> outer | `{type:'ready'}` | posted when the app is mounted |
| frame -> outer | `{type:'location', path}` | posted on every route change |

Scenes that need clicks (`review-dialog`, `approve-toast`) are implemented by each option listening for
`proto:scene` (see `baseline/scenes.ts`). The initial mode and route come in the iframe URL
(`app.html?mode=dark&path=/documents/doc-invoice-001`).

## Artifact constraints

The published artifact is `index.html` plus one sibling `app.html`, same origin.

- No external scripts. External stylesheets only from `fonts.googleapis.com`, and only on the outer page
  (Figtree, IBM Plex Sans, Geist Mono, with fallbacks). The app inlines its own fonts as `data:` URIs.
- Everything else is inline. `fetch` to other hosts is blocked (the mock API handles it in-page).
  `alert`, `confirm` and `prompt` do nothing; do not use `<a download>`.
- The outer page is wrapped in a doctype/head/body skeleton at publish time, so `index.html` has no
  such tags: it starts with `<title>`, the `claude:viewport-fit-sides` meta, `<style>`, then content and
  `<script>`. `app.html` is served as-is and is a full document.
- The outer page works at 400 px with no horizontal scroll, has the safe-area side gutter on one wrapper,
  colour tokens on bare `:root` with `prefers-color-scheme` and `[data-theme="dark"]` overrides, an
  explicit `body` background, visible focus, and respects reduced motion.
