"""Render every *.mmd here to a 2x PNG beside it: python render.py docs/diagrams (needs the playwright package and network for mermaid)."""
import sys, pathlib
from playwright.sync_api import sync_playwright
src_dir = pathlib.Path(sys.argv[1])
html = """<!doctype html><html><body style="margin:0;background:#fff">
<div id="out" style="display:inline-block;padding:16px;background:#fff"></div>
<script type="module">
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.esm.min.mjs';
mermaid.initialize({ startOnLoad: false, theme: 'neutral', fontFamily: 'Helvetica, Arial, sans-serif',
  flowchart: { useMaxWidth: false }, er: { useMaxWidth: false }, sequence: { useMaxWidth: false },
  state: { useMaxWidth: false } });
window.renderInto = async (id, text) => { document.getElementById('out').innerHTML = (await mermaid.render(id, text)).svg; };
window.ready = true;
</script></body></html>"""
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(device_scale_factor=2, viewport={"width": 2400, "height": 1600})
    page.set_content(html)
    page.wait_for_function("window.ready === true", timeout=30000)
    for mmd in sorted(src_dir.glob("*.mmd")):
        page.evaluate("([id, t]) => window.renderInto(id, t)", [mmd.stem, mmd.read_text()])
        page.wait_for_timeout(300)
        box = page.locator("#out")
        box.screenshot(path=str(mmd.with_suffix(".png")))
        print(mmd.stem, box.bounding_box())
    browser.close()
