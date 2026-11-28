"""
Layout and keyboard check for the Review console prototype (option C).

Serves prototypes/dist/c-console/ and opens app.html (the frame itself) at 360, 390, 768, 1024, 1280 and
1440 px, light and dark, on the list, a filtered list, three documents and with the review dialog open.
Fails on: console or page errors, horizontal page scroll, and (at 768 px and below) visible interactive
elements under 44 px that are not inline text links. At 1280 px dark it also drives the keyboard
(j, j, a, c, Escape, ]) and asserts the effects. Screenshots go to docs/ui/prototypes/c-console/layout/.

Run from anywhere:  ~/.cache/lomi-ui-e2e/venv/bin/python apps/web/prototypes/c-console/layout-check.py
(build first: bash apps/web/prototypes/build.sh c-console)
"""

import re
import socket
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

HERE = Path(__file__).resolve().parent
PROTOTYPES_DIR = HERE.parent
REPO_ROOT = PROTOTYPES_DIR.parents[2]
DIST_DIR = PROTOTYPES_DIR / "dist" / "c-console"
OUT_DIR = REPO_ROOT / "docs" / "ui" / "prototypes" / "c-console" / "layout"

VIEWPORTS = [(360, 740), (390, 844), (768, 1024), (1024, 768), (1280, 800), (1440, 900)]
SCHEMES = ["light", "dark"]
ROUTES = [
    "/",
    "/?filter=review",
    "/documents/doc-invoice-001",
    "/documents/doc-report-001",
    "/documents/doc-7b144d47-89dc-486a-833c-494c9fd46d80",
]
INVOICE = "/documents/doc-invoice-001"
MIN_TARGET = 44
TOUCH_WIDTH_LIMIT = 768
SETTLE_MS = 500

INTERACTIVE = (
    "a[href], button, input:not([type=hidden]), select, textarea, "
    "[role=tab], [role=combobox], [role=button], tr[tabindex]"
)

SMALL_TARGETS_JS = """
(args) => {
  const [selector, minimum] = args;
  const small = [];
  for (const element of document.querySelectorAll(selector)) {
    if (element.closest('[aria-hidden="true"]') || element.hasAttribute('disabled')) continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) continue;
    if (element.tagName === 'A' && style.display === 'inline') continue;
    if (rect.height < minimum - 0.5 || rect.width < minimum - 0.5) {
      const name = (element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 40);
      small.push(`${element.tagName.toLowerCase()} "${name}" ${Math.round(rect.width)}x${Math.round(rect.height)}`);
    }
  }
  return small;
}
"""


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:48] or "root"


def find_free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def start_server(port: int) -> subprocess.Popen:
    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(DIST_DIR)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(50):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=0.2).close()
            return server
        except OSError:
            time.sleep(0.1)
    server.kill()
    raise RuntimeError("the static server did not start")


class Check:
    def __init__(self, page: Page, label: str, width: int):
        self.page = page
        self.label = label
        self.width = width
        self.problems: list[str] = []
        self.shots = 0
        page.on("console", self.on_console)
        page.on("pageerror", lambda error: self.problems.append(f"[{label}] page error: {error}"))

    def on_console(self, message) -> None:
        if message.type == "error":
            self.problems.append(f"[{self.label}] console error: {message.text}")
        if message.type == "warning" and "[mock-api]" in message.text:
            self.problems.append(f"[{self.label}] mock API warning: {message.text}")

    def fail(self, text: str) -> None:
        self.problems.append(f"[{self.label}] {text}")

    def open(self, base: str, scheme: str, path: str) -> None:
        self.page.goto(f"{base}/app.html?mode={scheme}&path={path}")
        self.page.wait_for_selector("h1", timeout=8000)
        self.page.wait_for_function("!document.querySelector('[aria-label^=\"Loading\"]')", timeout=8000)
        self.page.wait_for_timeout(SETTLE_MS)

    def check_overflow(self, step: str) -> None:
        overflow = self.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        body_overflow = self.page.evaluate("document.body.scrollWidth - document.body.clientWidth")
        if overflow > 0 or body_overflow > 0:
            self.fail(f"horizontal page scroll by {max(overflow, body_overflow)}px on {step}")

    def check_targets(self, step: str) -> None:
        if self.width > TOUCH_WIDTH_LIMIT:
            return
        for small in self.page.evaluate(SMALL_TARGETS_JS, [INTERACTIVE, MIN_TARGET]):
            self.fail(f"target under {MIN_TARGET}px on {step}: {small}")

    def shot(self, name: str) -> None:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(OUT_DIR / f"{self.label}__{slug(name)}.png"))
        self.shots += 1

    def audit(self, step: str) -> None:
        self.check_overflow(step)
        self.check_targets(step)
        self.shot(step)


def selected_label(page: Page) -> str:
    return page.evaluate(
        "() => document.querySelector('ul[aria-label=Values] > li[data-selected=true]')?.getAttribute('aria-label') ?? ''"
    )


def run_keyboard_checks(check: Check, base: str) -> None:
    """j, j, a, then c opens the dialog, Escape closes it, ] moves to another document (1280 dark)."""
    page = check.page
    check.open(base, "dark", INVOICE)
    labels = page.evaluate("() => [...document.querySelectorAll('ul[aria-label=Values] > li')].map(li => li.getAttribute('aria-label'))")
    if len(labels) < 4:
        check.fail(f"keyboard: expected at least 4 values on the invoice, found {labels}")
        return
    if selected_label(page) != labels[0]:
        check.fail(f"keyboard: first value should start selected, got '{selected_label(page)}'")

    page.keyboard.press("j")
    page.keyboard.press("j")
    page.wait_for_timeout(100)
    third = labels[2]
    if selected_label(page) != third:
        check.fail(f"keyboard: j j should select '{third}', got '{selected_label(page)}'")
    focused = page.evaluate("() => document.activeElement?.closest('li')?.getAttribute('aria-label') ?? ''")
    if focused != third:
        check.fail(f"keyboard: focus should follow the selection to '{third}', got '{focused}'")
    page.keyboard.press("k")
    page.keyboard.press("j")
    if selected_label(page) != third:
        check.fail("keyboard: k then j should come back to the same value")

    page.keyboard.press("a")
    toast = page.get_by_text(f"Saved review for {third}.")
    try:
        toast.wait_for(state="visible", timeout=4000)
    except Exception:
        check.fail(f"keyboard: no toast 'Saved review for {third}.' after a")
    page.wait_for_timeout(700)
    after = selected_label(page)
    state = page.evaluate(
        "() => document.querySelector('ul[aria-label=Values] > li[data-selected=true] button')?.textContent ?? ''"
    )
    if after == third or "Needs review" not in state:
        check.fail(f"keyboard: a should jump to a value that needs review, selected '{after}' ({state[:40]})")
    check.shot("keyboard-after-approve")

    page.keyboard.press("c")
    try:
        page.get_by_role("dialog").wait_for(state="visible", timeout=3000)
    except Exception:
        check.fail("keyboard: c did not open the review dialog")
    page.wait_for_timeout(300)
    focus_id = page.evaluate("() => document.activeElement?.id ?? ''")
    if not focus_id.startswith("corrected-"):
        check.fail(f"keyboard: focus should be in 'Corrected value', got id '{focus_id}'")
    check.shot("keyboard-correct-dialog")
    page.keyboard.press("j")  # typing keys must not move the selection while the dialog is open
    page.keyboard.press("Escape")
    page.wait_for_timeout(300)
    if page.get_by_role("dialog").count() > 0:
        check.fail("keyboard: Escape did not close the dialog")
    if selected_label(page) != after:
        check.fail("keyboard: j inside the dialog moved the selection")

    title_before = page.locator("h1").inner_text()
    page.keyboard.press("]")
    page.wait_for_timeout(SETTLE_MS)
    title_after = page.locator("h1").inner_text()
    if title_before == title_after:
        check.fail(f"keyboard: ] did not open another document (still '{title_after}')")
    current = page.locator('a[aria-current="page"]')
    if current.count() != 1:
        check.fail("keyboard: the queue should mark exactly one open document with aria-current")
    page.keyboard.press("?")
    try:
        page.get_by_role("dialog").get_by_text("Keyboard shortcuts").wait_for(state="visible", timeout=2000)
    except Exception:
        check.fail("keyboard: ? did not open the shortcuts dialog")
    page.keyboard.press("Escape")


def run_context(browser, base: str, width: int, height: int, scheme: str) -> Check:
    context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=scheme, has_touch=width <= TOUCH_WIDTH_LIMIT)
    page = context.new_page()
    check = Check(page, f"{width}-{scheme}", width)

    for route in ROUTES:
        check.open(base, scheme, route)
        check.audit(route)

    check.open(base, scheme, INVOICE)
    if width < 1024:
        # Phone and tablet: tap a value, then look at the document tab (phone) before the dialog.
        if width < 768:
            page.locator('ul[aria-label=Values] > li button').nth(1).click()
            page.wait_for_timeout(SETTLE_MS)
            check.audit("invoice document tab")
            page.get_by_role("button", name="Back to values").click()
            page.wait_for_timeout(200)
    page.evaluate("() => window.dispatchEvent(new CustomEvent('proto:scene', { detail: 'review-dialog' }))")
    try:
        page.get_by_role("dialog").wait_for(state="visible", timeout=4000)
        page.wait_for_timeout(SETTLE_MS)
        check.audit("review dialog")
    except Exception:
        check.fail("the review-dialog scene did not open a dialog")

    if width == 1280 and scheme == "dark":
        run_keyboard_checks(check, base)
        check.open(base, scheme, INVOICE)
        page.evaluate("() => window.dispatchEvent(new CustomEvent('proto:scene', { detail: 'approve-toast' }))")
        try:
            page.get_by_text("Saved review for Total amount.").wait_for(state="visible", timeout=4000)
            page.wait_for_timeout(400)
            check.shot("approve toast")
        except Exception:
            check.fail("the approve-toast scene showed no toast")
    context.close()
    return check


def main() -> int:
    if not (DIST_DIR / "app.html").exists():
        print(f"{DIST_DIR}/app.html is missing. Run: bash apps/web/prototypes/build.sh c-console", file=sys.stderr)
        return 2
    port = find_free_port()
    server = start_server(port)
    checks: list[Check] = []
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            for width, height in VIEWPORTS:
                for scheme in SCHEMES:
                    checks.append(run_context(browser, f"http://127.0.0.1:{port}", width, height, scheme))
            browser.close()
    finally:
        server.kill()

    problems = [problem for check in checks for problem in check.problems]
    shots = sum(check.shots for check in checks)
    print(f"c-console layout: {len(checks)} runs, {shots} screenshots in {OUT_DIR}")
    for problem in problems:
        print(f"  FAIL {problem}")
    print("FAILED" if problems else "OK")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
