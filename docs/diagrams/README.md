# Diagrams

The `.mmd` files are the source (Mermaid 11). The `.png` files beside them are what the README shows, rendered with
`render.py` (Python Playwright, headless Chromium, mermaid 11.4.1 from jsdelivr):

```sh
pip install playwright && playwright install chromium
python docs/diagrams/render.py docs/diagrams
```

Edit the `.mmd`, rerun, and commit both. A diagram states a rule of the code: check it against the code it names
(`carryover.mmd` follows `decideCarryOver` in `packages/core/src/carryover/index.ts`).
