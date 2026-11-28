#!/usr/bin/env python3
"""Screenshot + layout-check script for @lomi/web. No backend needed.

Assumes the preview server (built with VITE_API_URL=<base-url>/api) is already
running at --base-url. Every /api/** request is answered from e2e/fixtures.
See README.md in this folder.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parent
FIXTURES = HERE / "fixtures"
REPO_ROOT = HERE.parents[2]

HEIGHTS = {360: 780, 390: 844, 768: 1024, 1024: 768, 1280: 800, 1440: 900}
ALL_WIDTHS = list(HEIGHTS)
ALL_MODES = ["light", "dark"]
READY_TIMEOUT = 15_000  # ms; list-error needs the query retry to finish


def fx(name: str):
    return json.loads((FIXTURES / name).read_text())


ERRORS = fx("errors.json")
DOC = {k: fx(f"detail-{k}.json")["data"]["id"] for k in (
    "invoice-v2", "lease", "report", "rejected-quote", "warnings", "failed",
    "queued", "extracting", "long-title")}
INVOICE = DOC["invoice-v2"]
EXTRACTING = DOC["extracting"]


# ---------------------------------------------------------------- readiness
def invoice_values(page):
    expect(page.get_by_role("list", name="Values")).to_be_visible(timeout=READY_TIMEOUT)


def title_ready(fixture: str):
    """Ready once the document title (first 40 chars, from the fixture) shows."""
    title = fx(fixture)["data"]["title"][:40]

    def ready(page):
        expect(page.get_by_role("heading", level=1, name=title).first).to_be_visible(timeout=READY_TIMEOUT)
    return ready


def text(t: str):
    return lambda page: expect(page.get_by_text(t).first).to_be_visible(timeout=READY_TIMEOUT)


def role(r: str, name: str | None = None):
    def ready(page):
        loc = page.get_by_role(r, name=name) if name else page.get_by_role(r)
        expect(loc.first).to_be_visible(timeout=READY_TIMEOUT)
    return ready


def wait_600(page):
    page.wait_for_timeout(600)


# ------------------------------------------------------------------ actions
def select_value(label):
    """Select a value row by clicking its label area, not its action buttons."""
    return lambda page: page.get_by_role("listitem", name=label).click(position={"x": 30, "y": 12})


def click_button(name: str):
    return lambda page: page.get_by_role("button", name=name).first.click()


def open_review(page):
    page.get_by_role("button", name="Correct Total amount").first.click()
    expect(page.get_by_role("dialog")).to_be_visible(timeout=READY_TIMEOUT)


def open_bulk_approve(page):
    page.get_by_role("button", name="Approve all pending").click()
    expect(page.get_by_role("dialog", name="Approve pending values")).to_be_visible(timeout=READY_TIMEOUT)


def open_and_approve(page):
    open_review(page)
    page.get_by_role("dialog").get_by_role("button", name="Approve").click()


# -------------------------------------------------------------------- views
# api keys: "list" (GET /documents): fixture file name | "empty" | "hold" | "abort" | error key
#           "detail": {(doc_id, version|None): fixture file}
#           "review": fixture file | error key  (POST /values/*/review)
# Optional per view: "ready" (callable), "actions" (callables run after ready),
# "ready_after" (callable after actions), "viewport_only", "widths" (list).
def detail_view(name, doc, fixture, **kw):
    return dict(name=name, path=f"/documents/{doc}", api={"detail": {(doc, None): fixture}},
                ready=kw.pop("ready", title_ready(fixture)), **kw)


VIEWS: list[dict] = [
    dict(name="list", path="/", api={"list": "list.json"},
         ready=lambda p: expect(p.get_by_role("link", name="Invoice — Meridian Office Supplies").first).to_be_visible(timeout=READY_TIMEOUT)),
    dict(name="list-empty", path="/", api={"list": "empty"}, ready=text("No documents yet")),
    dict(name="list-loading", path="/", api={"list": "hold"}, ready=wait_600, viewport_only=True),
    dict(name="list-error", path="/", api={"list": "database_unavailable"}, ready=role("alert")),
    dict(name="list-network-error", path="/", api={"list": "abort"}, ready=text("Cannot reach the API")),
    detail_view("detail-invoice-v2", INVOICE, "detail-invoice-v2.json", ready=invoice_values),
    detail_view("detail-invoice-v2-selected", INVOICE, "detail-invoice-v2.json", ready=invoice_values,
                actions=[select_value("Total amount")],
                ready_after=lambda p: expect(p.locator("mark").first).to_be_visible(timeout=READY_TIMEOUT)),
    dict(name="detail-invoice-v1-old", path=f"/documents/{INVOICE}?version=1",
         api={"detail": {(INVOICE, "1"): "detail-invoice-v1-old.json"}}, ready=text("older version")),
    detail_view("detail-lease-corrected", DOC["lease"], "detail-lease.json"),
    detail_view("detail-report-gap", DOC["report"], "detail-report.json"),
    detail_view("detail-rejected-quote", DOC["rejected-quote"], "detail-rejected-quote.json", ready=text("Rejected quote")),
    detail_view("detail-warnings", DOC["warnings"], "detail-warnings.json", ready=text("Parse warnings")),
    detail_view("detail-failed", DOC["failed"], "detail-failed.json", ready=role("button", "Retry extraction")),
    detail_view("detail-queued", DOC["queued"], "detail-queued.json"),
    detail_view("detail-extracting", EXTRACTING, "detail-extracting.json"),
    dict(name="detail-superseded", path=f"/documents/{EXTRACTING}?version=1",
         api={"detail": {(EXTRACTING, "1"): "detail-superseded.json"}},
         ready=title_ready("detail-superseded.json")),
    detail_view("detail-long-title", DOC["long-title"], "detail-long-title.json"),
    dict(name="detail-loading", path=f"/documents/{INVOICE}", api={"detail": "hold"}, ready=wait_600, viewport_only=True),
    dict(name="detail-not-found", path="/documents/does-not-exist", api={"detail": "document_not_found"}, ready=role("alert")),
    detail_view("review-dialog", INVOICE, "detail-invoice-v2.json", ready=invoice_values,
                actions=[open_review], ready_after=role("dialog"), viewport_only=True),
    detail_view("bulk-approve-dialog", INVOICE, "detail-invoice-v2.json", ready=invoice_values,
                actions=[open_bulk_approve], ready_after=role("dialog"), viewport_only=True),
    detail_view("review-dialog-gap", DOC["rejected-quote"], "detail-rejected-quote.json", ready=text("Rejected quote"),
                actions=[open_review], ready_after=role("dialog"), viewport_only=True),
    detail_view("review-dialog-error", INVOICE, "detail-invoice-v2.json", ready=invoice_values,
                api_extra={"review": "version_not_current"},
                actions=[open_and_approve],
                ready_after=lambda p: expect(p.get_by_role("dialog").get_by_role("alert").first).to_be_visible(timeout=READY_TIMEOUT),
                viewport_only=True),
    detail_view("toast-approved", INVOICE, "detail-invoice-v2.json", ready=invoice_values,
                api_extra={"review": "review-approved.json"},
                actions=[open_and_approve],
                ready_after=text("Saved review for Total amount."), viewport_only=True),
    dict(name="not-found", path="/this-page-does-not-exist", api={},
         ready=role("heading", "Page not found")),
]
for _v in VIEWS:
    _v["api"] = {**_v["api"], **_v.pop("api_extra", {})}

# ------------------------------------------------------------- JS checks
OVERFLOW_JS = """() => {
  const W = window.innerWidth;
  const over = document.documentElement.scrollWidth > W;
  if (!over) return null;
  const path = (el) => { const parts = []; while (el && el.nodeType === 1 && parts.length < 4) {
      let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id;
      parts.unshift(s); el = el.parentElement; } return parts.join(' > '); };
  const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) {
      if (['auto','scroll','hidden'].includes(getComputedStyle(p).overflowX)) return true; } return false; };
  const out = [];
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > W + 1 && !clipped(el)) {
      out.push({tag: el.tagName.toLowerCase(), path: path(el),
                text: (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 60),
                right: Math.round(r.right * 10) / 10});
      if (out.length >= 8) break;
    }
  }
  return {scrollWidth: document.documentElement.scrollWidth, innerWidth: W, elements: out};
}"""

TARGETS_JS = """() => {
  const sel = 'a, button, input:not([type=hidden]), select, textarea, [role=button], [role=combobox], [role=tab], [role=menuitem]';
  const dialog = document.querySelector('[role=dialog]');
  const scope = dialog || document;
  const out = [];
  for (const el of scope.querySelectorAll(sel)) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const tapTarget = el.tagName === 'INPUT' ? (el.closest('label') || el) : el;
    const r = tapTarget.getBoundingClientRect();
    if (r.width <= 1 && r.height <= 1) continue;  // sr-only
    if (r.width >= 44 && r.height >= 44) continue;
    const name = (el.getAttribute('aria-label') || el.innerText || el.value || el.getAttribute('placeholder') || el.title || '')
      .trim().replace(/\\s+/g, ' ').slice(0, 60);
    out.push({tag: el.tagName.toLowerCase(), role: el.getAttribute('role'), name,
              width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10,
              inline: el.tagName === 'A' && cs.display === 'inline'});
  }
  return out;
}"""

FORCE_MODE_JS = """(dark) => {
  const el = document.documentElement;
  if (el.classList.contains('dark') === dark) return false;
  el.classList.toggle('dark', dark);
  return true;
}"""


# ---------------------------------------------------------------- routing
def envelope(data):
    return json.dumps({"success": True, "data": data})


def make_router(view: dict, unexpected: list[str]):
    api = view["api"]

    def respond(route, spec, kind):
        """spec: fixture file | 'empty' | 'hold' | 'abort' | error key."""
        if spec == "hold":
            return  # never answered
        if spec == "abort":
            return route.abort("failed")
        if spec == "empty":
            return route.fulfill(status=200, content_type="application/json", body=envelope([]))
        if spec in ERRORS:
            e = ERRORS[spec]
            return route.fulfill(status=e["status"], content_type="application/json", body=json.dumps(e["body"]))
        return route.fulfill(status=200, content_type="application/json", body=(FIXTURES / spec).read_text())

    def handler(route):
        req = route.request
        u = urlparse(req.url)
        path = re.sub(r"^/api", "", u.path).rstrip("/") or "/"
        method = req.method
        if method == "GET" and path == "/documents":
            return respond(route, api.get("list", "list.json"), "list")
        m = re.fullmatch(r"/documents/([^/]+)", path)
        if method == "GET" and m and "detail" in api:
            d = api["detail"]
            if isinstance(d, str):
                return respond(route, d, "detail")
            version = parse_qs(u.query).get("version", [None])[0]
            spec = d.get((m.group(1), version))
            if spec:
                return respond(route, spec, "detail")
        if method == "POST" and re.fullmatch(r"/values/[^/]+/review", path) and "review" in api:
            return respond(route, api["review"], "review")
        unexpected.append(f"{method} {req.url}")
        print(f"    UNEXPECTED API REQUEST: {method} {req.url}", file=sys.stderr)
        route.abort("failed")

    return handler


# -------------------------------------------------------------------- main
def run_shot(browser_ctx, base_url, view, width, mode, args, out_dir):
    unexpected: list[str] = []
    console_errors: list[str] = []
    rec = dict(view=view["name"], width=width, mode=mode, file=f"{view['name']}__{width}__{mode}.png",
               mode_forced=False, overflow=None, small_targets=[], console_errors=console_errors,
               unexpected_requests=unexpected, ready=True)
    page = browser_ctx.new_page()
    page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
    page.route("**/api/**", make_router(view, unexpected))
    try:
        page.goto(base_url + view["path"], wait_until="domcontentloaded")
        view["ready"](page)
        for act in view.get("actions", []):
            act(page)
        if view.get("ready_after"):
            view["ready_after"](page)
        rec["mode_forced"] = bool(page.evaluate(FORCE_MODE_JS, mode == "dark"))
        page.evaluate("document.fonts.ready.then(() => true)")
        page.wait_for_timeout(250)
        page.screenshot(path=str(out_dir / rec["file"]), full_page=not view.get("viewport_only"))
        rec["overflow"] = page.evaluate(OVERFLOW_JS)
        if width <= 768:
            rec["small_targets"] = page.evaluate(TARGETS_JS)
    except Exception as e:  # noqa: BLE001
        rec["ready"] = False
        rec["error"] = str(e).splitlines()[0][:300]
        print(f"    FAILED {rec['file']}: {rec['error']}", file=sys.stderr)
    finally:
        page.unroute_all(behavior="ignoreErrors")  # releases "hold" routes quietly
        page.close()
    return rec


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", help="output dir (relative paths resolve from the repo root)")
    ap.add_argument("--base-url", default="http://localhost:4173")
    ap.add_argument("--widths", default=",".join(map(str, ALL_WIDTHS)))
    ap.add_argument("--modes", default=",".join(ALL_MODES))
    ap.add_argument("--views", default="")
    ap.add_argument("--theme", default=None)
    ap.add_argument("--strict", action="store_true")
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()

    names = [v["name"] for v in VIEWS]
    if args.list:
        print("\n".join(names))
        return 0
    if not args.out:
        ap.error("--out is required")
    widths = [int(w) for w in args.widths.split(",") if w]
    for w in widths:
        if w not in HEIGHTS:
            ap.error(f"unknown width {w}; known: {ALL_WIDTHS}")
    modes = [m for m in args.modes.split(",") if m]
    for m in modes:
        if m not in ALL_MODES:
            ap.error(f"unknown mode {m}")
    wanted = [v for v in args.views.split(",") if v]
    for v in wanted:
        if v not in names:
            ap.error(f"unknown view {v}; known: {', '.join(names)}")
    views = [v for v in VIEWS if not wanted or v["name"] in wanted]

    out_dir = Path(args.out)
    if not out_dir.is_absolute():
        out_dir = REPO_ROOT / out_dir
    out_dir.mkdir(parents=True, exist_ok=True)

    init = f"localStorage.setItem('lomi-ui-mode', %s);" + (
        f"localStorage.setItem('lomi-ui-theme', {json.dumps(args.theme)});" if args.theme else "")

    shots: list[dict] = []
    t0 = time.time()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        # contexts are per (width, mode); iterate view-major for per-view progress
        ctxs = {}
        for w in widths:
            for m in modes:
                ctx = browser.new_context(
                    viewport={"width": w, "height": HEIGHTS[w]}, device_scale_factor=1,
                    reduced_motion="reduce", color_scheme=m, locale="en-US", timezone_id="UTC")
                ctx.add_init_script(init % json.dumps(m))
                ctxs[(w, m)] = ctx
        for v in views:
            n_before = len(shots)
            for w in widths:
                if v.get("widths") and w not in v["widths"]:
                    continue
                for m in modes:
                    shots.append(run_shot(ctxs[(w, m)], args.base_url, v, w, m, args, out_dir))
            mine = shots[n_before:]
            bad = sum(1 for s in mine if not s["ready"])
            print(f"[{time.time() - t0:6.1f}s] {v['name']}: {len(mine)} shots, {bad} failed")
        browser.close()

    summary = dict(
        shots=len(shots),
        failed_ready=sum(1 for s in shots if not s["ready"]),
        unexpected_requests=sum(len(s["unexpected_requests"]) for s in shots),
        overflow=sum(1 for s in shots if s["overflow"]),
        small_targets=sum(len(s["small_targets"]) for s in shots),
        small_targets_non_inline=sum(1 for s in shots for t in s["small_targets"] if not t["inline"]),
        mode_forced=sum(1 for s in shots if s["mode_forced"]),
        console_errors=sum(len(s["console_errors"]) for s in shots),
    )
    (out_dir / "report.json").write_text(json.dumps(dict(summary=summary, shots=shots), indent=2))

    # table
    print("\nview".ljust(30), "shots", "overflow widths".ljust(28), "small targets per width (non-inline/all)")
    for v in views:
        vs = [s for s in shots if s["view"] == v["name"]]
        ow = sorted({s["width"] for s in vs if s["overflow"]})
        st = {}
        for s in vs:
            if s["width"] <= 768 and s["mode"] == modes[0]:
                st[s["width"]] = f"{sum(1 for t in s['small_targets'] if not t['inline'])}/{len(s['small_targets'])}"
        print(v["name"].ljust(29), str(len(vs)).rjust(5), (",".join(map(str, ow)) or "-").ljust(28),
              " ".join(f"{w}:{c}" for w, c in st.items()) or "-")
    print("\nsummary:", json.dumps(summary))

    fail = summary["failed_ready"] or summary["unexpected_requests"]
    if args.strict and (summary["overflow"] or summary["small_targets_non_inline"]):
        fail = True
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
