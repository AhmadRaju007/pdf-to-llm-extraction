#!/usr/bin/env python3
"""Write one static HTML page showing before/after screenshots side by side.

Usage: compare.py --before DIR --after DIR --out FILE.html
File names are <view>__<width>__<mode>.png. Image paths are relative to FILE.html.
"""
import argparse
import html
import os
from pathlib import Path


def parse(name):
    view, width, mode = name[:-4].rsplit("__", 2)
    return view, int(width), mode


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--before", required=True)
    ap.add_argument("--after", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    before, after, out = Path(a.before), Path(a.after), Path(a.out)
    names = {p.name for d in (before, after) if d.is_dir() for p in d.glob("*__*__*.png")}
    items = sorted(names, key=lambda n: (parse(n)[0], parse(n)[1], parse(n)[2]))
    base = out.resolve().parent

    def cell(d, n):
        if not (d / n).exists():
            return '<div class="none">no screenshot</div>'
        rel = html.escape(os.path.relpath((d / n).resolve(), base))
        return f'<img loading="lazy" src="{rel}" alt="{html.escape(n)}">'

    rows, cur = [], None
    for n in items:
        v, w, m = parse(n)
        if v != cur:
            rows.append(f'<h2 data-view="{html.escape(v)}">{html.escape(v)}</h2>')
            cur = v
        rows.append(
            f'<section data-view="{html.escape(v)}" data-width="{w}" data-mode="{m}">'
            f'<h3>{w}px, {m}</h3><div class="pair"><figure><figcaption>before</figcaption>{cell(before, n)}</figure>'
            f'<figure><figcaption>after</figcaption>{cell(after, n)}</figure></div></section>')
    widths = sorted({parse(n)[1] for n in items})
    modes = sorted({parse(n)[2] for n in items})
    btn = lambda kind, vals: "".join(f'<button data-{kind}="{v}" class="on">{v}</button>' for v in vals)
    page = f"""<!doctype html><html><head><meta charset="utf-8"><title>UI compare</title>
<style>body{{font:14px sans-serif;margin:16px}}.bar{{position:sticky;top:0;background:#fff;padding:8px 0;z-index:1}}
button{{margin-right:4px}}button.on{{background:#222;color:#fff}}.pair{{display:flex;gap:12px;align-items:flex-start;overflow-x:auto}}
figure{{margin:0;flex:1 1 0;min-width:0}}img{{max-width:100%;border:1px solid #ccc}}.none{{padding:24px;color:#a00;border:1px dashed #a00}}
h2{{margin:24px 0 0}}h3{{margin:8px 0 4px;font-weight:normal}}</style></head><body>
<div class="bar"><input id="q" placeholder="filter by view name"> {btn("width", widths)} {btn("mode", modes)}</div>
{"".join(rows)}
<script>
const off={{width:new Set(),mode:new Set()}};
function apply(){{const q=document.getElementById('q').value.toLowerCase();
const shown=new Set();
document.querySelectorAll('section').forEach(s=>{{const ok=s.dataset.view.includes(q)&&!off.width.has(s.dataset.width)&&!off.mode.has(s.dataset.mode);
s.hidden=!ok;if(ok)shown.add(s.dataset.view);}});
document.querySelectorAll('h2').forEach(h=>h.hidden=!shown.has(h.dataset.view));}}
document.getElementById('q').oninput=apply;
document.querySelectorAll('button').forEach(b=>b.onclick=()=>{{const k=b.dataset.width?'width':'mode',v=b.dataset.width||b.dataset.mode;
off[k].has(v)?off[k].delete(v):off[k].add(v);b.classList.toggle('on');apply();}});
</script></body></html>"""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page)
    print(f"wrote {out} ({len(items)} files)")


if __name__ == "__main__":
    main()
