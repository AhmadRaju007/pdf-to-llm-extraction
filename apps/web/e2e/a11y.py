#!/usr/bin/env python3
"""Accessibility checks for @lomi/web. Same fixture routing as screenshots.py (imported, not copied).

Run through `bash apps/web/e2e/run.sh --script a11y.py`. Exits 1 if any check fails.
"""
from __future__ import annotations

import argparse
import json
import sys

from playwright.sync_api import sync_playwright, expect

from screenshots import DOC, FIXTURES, HEIGHTS, INVOICE, READY_TIMEOUT, fx, make_router

INVOICE_API = {"detail": {(INVOICE, None): "detail-invoice-v2.json"}, "list": "list.json"}
TAB_STOPS = 40
FAILURES: list[str] = []


def fail(check: str, message: str) -> None:
    FAILURES.append(f"{check}: {message}")
    print(f"  FAIL {check}: {message}")


def passed(check: str, message: str) -> None:
    print(f"  ok   {check}: {message}")


def new_page(browser, width: int, mode: str = "light", reduced_motion: str = "no-preference", api: dict | None = None):
    context = browser.new_context(
        viewport={"width": width, "height": HEIGHTS[width]}, reduced_motion=reduced_motion,
        color_scheme=mode, locale="en-US", timezone_id="UTC")
    context.add_init_script(f"localStorage.setItem('lomi-ui-mode', {json.dumps(mode)});")
    page = context.new_page()
    unexpected: list[str] = []
    page.route("**/api/**", make_router({"api": api or INVOICE_API}, unexpected))
    page.unexpected = unexpected
    page.posts = []

    def record_review(route):
        body = json.loads(route.request.post_data or "{}")
        page.posts.append(body)
        fixture = "review-corrected.json" if body.get("decision") == "corrected" else "review-approved.json"
        route.fulfill(status=200, content_type="application/json", body=(FIXTURES / fixture).read_text())

    page.route("**/api/values/*/review", record_review)
    return page


def goto(page, base_url: str, path: str, ready_name: str | None = None) -> None:
    page.goto(base_url + path, wait_until="domcontentloaded")
    if ready_name:
        expect(page.get_by_role("heading", level=1, name=ready_name).first).to_be_visible(timeout=READY_TIMEOUT)


DESCRIBE_FOCUS_JS = """() => {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const cs = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const label = el.getAttribute('aria-label') || (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 40) || el.getAttribute('title') || '';
  const header = document.querySelector('header');
  const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
  const cx = Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth - 1);
  const cy = Math.min(Math.max(rect.top + rect.height / 2, 0), window.innerHeight - 1);
  const top = document.elementFromPoint(cx, cy);
  return {
    tag: el.tagName.toLowerCase(), role: el.getAttribute('role'), name: label,
    outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth),
    boxShadow: cs.boxShadow,
    inViewport: rect.bottom > 0 && rect.top < window.innerHeight && rect.right <= window.innerWidth + 1 && rect.left >= -1,
    hiddenBehindHeader: !(header && header.contains(el)) && rect.top < headerBottom - 1 && rect.bottom > 0,
    covered: !!top && !el.contains(top) && !top.contains(el),
    size: [Math.round(rect.width), Math.round(rect.height)],
  };
}"""


def has_focus_indicator(info: dict) -> bool:
    outline = info["outlineStyle"] != "none" and info["outlineWidth"] >= 2
    ring = info["boxShadow"] not in ("none", "")
    return outline or ring


def describe(info: dict) -> str:
    return f"<{info['tag']}{' role=' + info['role'] if info['role'] else ''}> \"{info['name']}\""


# ------------------------------------------------------------ 1. keyboard
def focus_name(page) -> str:
    info = page.evaluate(DESCRIBE_FOCUS_JS)
    return describe(info) if info else "<body>"


def tab_until(page, matches, limit: int = 80) -> bool:
    for _ in range(limit):
        page.keyboard.press("Tab")
        info = page.evaluate(DESCRIBE_FOCUS_JS)
        if info and matches(info):
            return True
    return False


def selected_label(page) -> str | None:
    item = page.locator("li[aria-current='true']")
    if item.count() == 0:
        return None
    return item.first.get_attribute("aria-label")


def check_keyboard_review(browser, base_url: str) -> None:
    check = "keyboard-review"
    page = new_page(browser, 1280, api=INVOICE_API)
    goto(page, base_url, "/")
    link_title = "Invoice — Meridian Office Supplies"
    expect(page.get_by_role("link", name=link_title).first).to_be_visible(timeout=READY_TIMEOUT)
    reached = tab_until(page, lambda info: info["tag"] == "a" and info["name"] == link_title)
    if not reached:
        return fail(check, f"Tab never reached the link '{link_title}'")
    page.keyboard.press("Enter")
    expect(page.get_by_role("list", name="Values")).to_be_visible(timeout=READY_TIMEOUT)
    passed(check, "reached the invoice link with Tab and opened it with Enter")

    for _ in range(5):
        if selected_label(page) == "Total amount":
            break
        page.keyboard.press("j")
    if selected_label(page) != "Total amount":
        return fail(check, f"j never selected Total amount (selected: {selected_label(page)})")
    passed(check, "j selected Total amount")

    page.keyboard.press("a")
    page.wait_for_timeout(500)
    approved = [body for body in page.posts if body.get("decision") == "approved"]
    if not approved:
        fail(check, f"'a' did not POST decision approved (posts: {page.posts})")
    else:
        passed(check, "'a' POSTed {decision: approved}")
    toast = page.get_by_text("Saved review for Total amount.")
    try:
        expect(toast.first).to_be_visible(timeout=3000)
        passed(check, "toast 'Saved review for Total amount.' appeared")
    except AssertionError:
        fail(check, "no toast after approving with 'a'")

    other = selected_label(page)
    if other is None or other == "Total amount":
        page.keyboard.press("j")
        other = selected_label(page)
    page.keyboard.press("c")
    dialog = page.get_by_role("dialog")
    try:
        expect(dialog).to_be_visible(timeout=3000)
    except AssertionError:
        return fail(check, f"'c' did not open the dialog for {other}")
    focused = page.evaluate("document.activeElement && document.activeElement.id")
    if focused != "review-corrected-value":
        fail(check, f"focus in dialog is {focus_name(page)}, expected the Corrected value input")
    else:
        passed(check, f"'c' opened the dialog for {other}; focus is in Corrected value")

    page.keyboard.type("2026-12-31")
    if not tab_until(page, lambda info: info["name"] == "Save correction", limit=6):
        return fail(check, "Tab never reached Save correction")
    page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    corrected = [body for body in page.posts if body.get("decision") == "corrected"]
    if not corrected:
        fail(check, f"Enter on Save correction did not POST decision corrected (posts: {page.posts})")
    else:
        passed(check, f"Save correction POSTed {corrected[-1]}")
    try:
        expect(dialog).to_be_hidden(timeout=3000)
        passed(check, f"dialog closed after saving; focus is now {focus_name(page)}")
    except AssertionError:
        fail(check, "dialog stayed open after saving the correction")

    page.keyboard.press("c")
    expect(dialog).to_be_visible(timeout=3000)
    page.keyboard.press("Escape")
    try:
        expect(dialog).to_be_hidden(timeout=3000)
    except AssertionError:
        return fail(check, "Escape did not close the dialog")
    page.wait_for_timeout(300)
    info = page.evaluate(DESCRIBE_FOCUS_JS)
    after_escape = describe(info) if info else "<body>"
    if info is None:
        fail(check, "after Escape focus fell back to <body>")
    else:
        passed(check, f"Escape closed the dialog; focus returned to {after_escape}")
    print(f"  FOCUS AFTER CLOSING REVIEW DIALOG: {after_escape}")
    page.context.close()


# ---------------------------------------------------------- 2. focus visible
def walk_tab_stops(page, label: str) -> None:
    check = f"focus-visible[{label}]"
    problems = []
    seen = 0
    for _ in range(TAB_STOPS):
        page.keyboard.press("Tab")
        page.wait_for_timeout(40)
        info = page.evaluate(DESCRIBE_FOCUS_JS)
        if info is None:
            continue
        seen += 1
        if not has_focus_indicator(info):
            problems.append(f"{describe(info)} has no focus indicator (outline {info['outlineStyle']} {info['outlineWidth']}px, shadow {info['boxShadow']})")
        if not info["inViewport"] and info["size"][0] > 0:
            problems.append(f"{describe(info)} is not in the viewport after focus")
        if info["hiddenBehindHeader"]:
            problems.append(f"{describe(info)} is behind the top bar")
        if info["covered"]:
            problems.append(f"{describe(info)} is covered by another element")
    if problems:
        for problem in dict.fromkeys(problems):
            fail(check, problem)
    else:
        passed(check, f"{seen} tab stops, all with a visible ring, in view and uncovered")


def check_focus_visible(browser, base_url: str) -> None:
    for width, mode in ((1280, "light"), (1280, "dark"), (390, "light")):
        for page_name, path, ready in (
            ("list", "/", "Documents"),
            ("detail", f"/documents/{INVOICE}", fx("detail-invoice-v2.json")["data"]["title"]),
        ):
            page = new_page(browser, width, mode)
            goto(page, base_url, path)
            if page_name == "detail":
                expect(page.get_by_role("list", name="Values")).to_be_visible(timeout=READY_TIMEOUT)
            else:
                expect(page.get_by_role("link", name="Invoice — Meridian Office Supplies").first).to_be_visible(timeout=READY_TIMEOUT)
            walk_tab_stops(page, f"{page_name} {width} {mode}")
            page.context.close()


# ---------------------------------------------------------- 3. reduced motion
RUNNING_ANIMATIONS_JS = """() => document.getAnimations()
  .filter((animation) => animation.playState === 'running')
  .map((animation) => {
    const timing = animation.effect.getComputedTiming();
    const target = animation.effect.target;
    return {target: target ? target.tagName.toLowerCase() + '.' + String(target.className).slice(0, 40) : '?',
            name: animation.animationName || animation.transitionProperty || '?',
            durationMs: timing.duration, iterations: timing.iterations};
  })
  .filter((entry) => entry.durationMs > 0.01 || entry.iterations === Infinity)"""


def check_reduced_motion(browser, base_url: str) -> None:
    check = "reduced-motion"
    extracting_id = DOC["extracting"]
    api = {"detail": {(extracting_id, None): "detail-extracting.json", (INVOICE, None): "detail-invoice-v2.json"}}
    page = new_page(browser, 1280, reduced_motion="reduce", api=api)
    page.add_init_script("""window.__scrollCalls = [];
      const original = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (arg) { window.__scrollCalls.push(arg && arg.behavior); return original.call(this, arg); };""")
    goto(page, base_url, f"/documents/{extracting_id}", fx("detail-extracting.json")["data"]["title"][:40])
    dot = page.locator(".animate-pulse, [class*='animate-pulse']")
    page.wait_for_timeout(500)
    if dot.count() == 0:
        fail(check, "no pulsing dot found on the extracting fixture")
    else:
        name = dot.first.evaluate("(el) => getComputedStyle(el).animationName")
        count = dot.first.evaluate("(el) => el.getAnimations().length")
        if name != "none" and count > 0:
            fail(check, f"pulsing dot still animates (animation-name {name}, {count} animations)")
        else:
            passed(check, f"pulsing dot has no running animation (animation-name {name})")
    running = page.evaluate(RUNNING_ANIMATIONS_JS)
    if running:
        fail(check, f"running animations on the extracting page: {running}")
    else:
        passed(check, "no running animation or transition longer than 0.01 ms on the extracting page")

    goto(page, base_url, f"/documents/{INVOICE}")
    expect(page.get_by_role("list", name="Values")).to_be_visible(timeout=READY_TIMEOUT)
    page.keyboard.press("j")
    page.keyboard.press("j")
    page.wait_for_timeout(200)
    calls = page.evaluate("window.__scrollCalls")
    smooth = [behavior for behavior in calls if behavior == "smooth"]
    behavior = page.evaluate("getComputedStyle(document.documentElement).scrollBehavior")
    if smooth or behavior == "smooth":
        fail(check, f"smooth scrolling under reduced motion (calls {calls}, scroll-behavior {behavior})")
    else:
        passed(check, f"selection scroll is instant (scrollIntoView behaviours {calls}, scroll-behavior {behavior})")

    page.keyboard.press("c")
    expect(page.get_by_role("dialog")).to_be_visible(timeout=3000)
    page.wait_for_timeout(300)
    running = page.evaluate(RUNNING_ANIMATIONS_JS)
    if running:
        fail(check, f"running animations with the review dialog open: {running}")
    else:
        passed(check, "review dialog opens with no animation longer than 0.01 ms")
    page.context.close()


# ---------------------------------------------------- 4. landmarks and names
LANDMARKS_JS = """() => {
  const visible = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && (r.width > 0 || r.height > 0); };
  const textOf = (el) => (el.innerText || el.textContent || '').trim();
  const nameOf = (el) => {
    const label = el.getAttribute('aria-label'); if (label) return label.trim();
    const by = el.getAttribute('aria-labelledby');
    if (by) { const joined = by.split(/\\s+/).map((id) => { const t = document.getElementById(id); return t ? textOf(t) : ''; }).join(' ').trim(); if (joined) return joined; }
    if (el.labels && el.labels.length) { const t = Array.from(el.labels).map(textOf).join(' ').trim(); if (t) return t; }
    if (el.tagName === 'IMG') return el.getAttribute('alt') || '';
    const content = textOf(el); if (content) return content;
    const title = el.getAttribute('title'); if (title) return title.trim();
    const img = el.querySelector('img[alt]'); if (img && img.alt) return img.alt;
    return '';
  };
  const describeEl = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.getAttribute('role') ? '[role=' + el.getAttribute('role') + ']' : '');
  const result = {mains: 0, h1s: 0, navs: [], unnamed: [], undecorated: [], duplicateIds: []};
  result.mains = Array.from(document.querySelectorAll('main, [role=main]')).filter(visible).length;
  result.h1s = Array.from(document.querySelectorAll('h1, [role=heading][aria-level="1"]')).filter(visible).length;
  result.navs = Array.from(document.querySelectorAll('nav, [role=navigation]')).map((el) => ({name: el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || '', visible: visible(el)}));
  const controls = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=combobox], [role=menuitem], [role=switch], [role=checkbox]';
  for (const el of document.querySelectorAll(controls)) {
    if (!visible(el) || el.closest('[aria-hidden=true]')) continue;
    if (!nameOf(el)) result.unnamed.push(describeEl(el) + ' in ' + (el.closest('li,tr,section,header,nav,main')?.tagName.toLowerCase() || 'body'));
  }
  for (const svg of document.querySelectorAll('svg')) {
    if (svg.closest('[aria-hidden=true]')) continue;
    if (svg.getAttribute('role') === 'img' && svg.getAttribute('aria-label')) continue;
    if (svg.querySelector('title')) continue;
    result.undecorated.push('svg in ' + (svg.parentElement ? describeEl(svg.parentElement) : '?'));
  }
  const counts = {};
  for (const el of document.querySelectorAll('[id]')) counts[el.id] = (counts[el.id] || 0) + 1;
  result.duplicateIds = Object.entries(counts).filter(([, n]) => n > 1).map(([id, n]) => id + ' x' + n);
  return result;
}"""


def check_landmarks(browser, base_url: str) -> None:
    pages = (
        ("list", "/", {"list": "list.json"}, lambda p: expect(p.get_by_role("link", name="Invoice — Meridian Office Supplies").first).to_be_visible(timeout=READY_TIMEOUT)),
        ("detail", f"/documents/{INVOICE}", INVOICE_API, lambda p: expect(p.get_by_role("list", name="Values")).to_be_visible(timeout=READY_TIMEOUT)),
        ("not-found", "/nope", {}, lambda p: expect(p.get_by_role("heading", name="Page not found")).to_be_visible(timeout=READY_TIMEOUT)),
    )
    for width in (1280, 390):
        for name, path, api, ready in pages:
            check = f"landmarks[{name} {width}]"
            page = new_page(browser, width, api=api)
            goto(page, base_url, path)
            ready(page)
            info = page.evaluate(LANDMARKS_JS)
            problems = []
            if info["mains"] != 1:
                problems.append(f"{info['mains']} visible main landmarks (want 1)")
            if info["h1s"] != 1:
                problems.append(f"{info['h1s']} visible h1 (want 1)")
            visible_navs = [nav for nav in info["navs"] if nav["visible"]]
            if width >= 1024 and not any(nav["name"] for nav in visible_navs):
                problems.append(f"no visible nav with an accessible name ({info['navs']})")
            problems += [f"nav without a name: {nav}" for nav in info["navs"] if nav["visible"] and not nav["name"]]
            problems += [f"control without an accessible name: {item}" for item in info["unnamed"]]
            problems += [f"icon not aria-hidden: {item}" for item in info["undecorated"]]
            problems += [f"duplicate id {item}" for item in info["duplicateIds"]]
            if problems:
                for problem in problems:
                    fail(check, problem)
            else:
                passed(check, "one main, one h1, named nav, named controls, icons hidden, ids unique")
            page.context.close()


# ----------------------------------------------------------------- 6. long text
def check_long_title(browser, base_url: str) -> None:
    long_doc = DOC["long-title"]
    long_title = fx("detail-long-title.json")["data"]["title"]
    list_items = fx("list.json")["data"]
    long_item = max(list_items, key=lambda item: len(item["title"]))
    api = {"list": "list.json", "detail": {(long_doc, None): "detail-long-title.json"}}
    for width in (360, 1280):
        check = f"long-text[{width}]"
        page = new_page(browser, width, api=api)
        goto(page, base_url, "/")
        link = page.get_by_role("link", name=long_item["title"][:30]).first
        expect(link).to_be_visible(timeout=READY_TIMEOUT)
        overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
        if overflow:
            fail(check, "list page overflows horizontally")
        link.focus()
        page.keyboard.press("Shift+Tab")
        page.keyboard.press("Tab")
        try:
            expect(page.get_by_role("tooltip").first).to_contain_text(long_item["title"][:30], timeout=3000)
            passed(check, f"list: keyboard focus on the long title link shows the tooltip ({len(long_item['title'])} chars)")
        except AssertionError:
            fail(check, "list: focusing the long title link shows no tooltip with the full title")
        page.context.close()

        page = new_page(browser, width, api=api)
        goto(page, base_url, f"/documents/{long_doc}", long_title[:40])
        overflow = page.evaluate("document.documentElement.scrollWidth > window.innerWidth")
        if overflow:
            fail(check, "detail page overflows horizontally")
        else:
            passed(check, "list and detail have no horizontal overflow")
        heading = page.get_by_role("heading", level=1).first
        box = heading.bounding_box()
        if box is None or box["x"] + box["width"] > width + 1:
            fail(check, f"detail heading extends past the viewport: {box}")
        else:
            passed(check, f"detail heading fits ({round(box['width'])}px wide)")
        page.context.close()


CHECKS = {
    "keyboard": check_keyboard_review,
    "focus": check_focus_visible,
    "motion": check_reduced_motion,
    "landmarks": check_landmarks,
    "long-text": check_long_title,
}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://localhost:4173")
    parser.add_argument("--checks", default=",".join(CHECKS))
    args = parser.parse_args()
    names = [name for name in args.checks.split(",") if name]
    for name in names:
        if name not in CHECKS:
            parser.error(f"unknown check {name}; known: {', '.join(CHECKS)}")

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        for name in names:
            print(f"[{name}]")
            try:
                CHECKS[name](browser, args.base_url)
            except Exception as error:  # noqa: BLE001
                fail(name, f"crashed: {str(error).splitlines()[0][:300]}")
        browser.close()

    print(f"\nsummary: {len(names)} checks run, {len(FAILURES)} failures")
    for failure in FAILURES:
        print(f"  - {failure}")
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
