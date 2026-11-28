# Web UI screenshots and layout checks

Playwright (Python) script that screenshots every view of `@lomi/web` at six widths in light and dark mode, and checks horizontal overflow and tap targets. No backend needed: every `/api/**` request is answered from `fixtures/` (recorded from a real stack with `LLM_PROVIDER=fake`). An API request a view did not declare fails the run.

## Run

From the repo root:

    bash apps/web/e2e/run.sh --out docs/ui/before

`run.sh` builds the app with `VITE_API_URL=http://localhost:4173/api` into `e2e/dist` (ignored), serves it with `vite preview` on port 4173, runs `screenshots.py`, and stops the server. `PYTHON` overrides the interpreter (default `~/.cache/lomi-ui-e2e/venv/bin/python`, needs `playwright` and Chromium). All arguments go to `screenshots.py`.

Options: `--out DIR` (required, relative to the repo root), `--base-url`, `--widths 360,390,768,1024,1280,1440`, `--modes light,dark`, `--views a,b` (unknown name is an error), `--theme NAME`, `--strict` (exit 1 on any overflow or non-inline small tap target), `--list`.

Output: `<out>/<view>__<width>__<mode>.png` and `<out>/report.json` (per shot: overflow, small targets, console errors, unexpected requests, `mode_forced`). Exit 1 if a view misses its ready condition, an undeclared API request happens, or (with `--strict`) a layout finding. `docs/ui/` is git-ignored.

Dark mode: an init script sets `localStorage["lomi-ui-mode"]` (and `lomi-ui-theme` with `--theme`). If the page does not honour it, the `dark` class is forced and the shot is marked `mode_forced`.

## Compare

    python apps/web/e2e/compare.py --before docs/ui/before --after docs/ui/after --out docs/ui/compare.html

## Views

`VIEWS` at the top of `screenshots.py` is a list of dicts: `name`, `path`, `api` (list/detail/review routing: fixture file, `empty`, `hold`, `abort`, or an `errors.json` key), `ready` (callable), optional `actions` (callables), `ready_after`, `viewport_only`, `widths` (limit to certain widths). Locators use role and name, not CSS classes. Tap targets are checked at widths up to 768; with a dialog open only the dialog is checked.
