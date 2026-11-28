"""Layout check for the Reading room prototype (option B).

Usage: ~/.cache/lomi-ui-e2e/venv/bin/python apps/web/prototypes/b-reading-room/layout-check.py

Serves prototypes/dist/b-reading-room/ and opens app.html at 360, 390, 768, 1024, 1280 and 1440 px, light
and dark, on the list, the "needs review" list, the invoice, the market report, the long-title document and
with the review dialog open. Fails on:
  - horizontal page scroll (any width),
  - at 1280 px (and wider, from lg up): two margin notes that overlap, or a note whose top is more than
    160 px from its quote's anchor,
  - at 768 px and narrower: a visible interactive element under 44 px (inline text links are not counted),
  - console errors, page errors and mock-API warnings.
Screenshots go to docs/ui/prototypes/b-reading-room/layout/.
"""

import socket
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

OPTION = "b-reading-room"
PROTOTYPES_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = PROTOTYPES_DIR.parents[2]
OUT_DIR = REPO_ROOT / "docs" / "ui" / "prototypes" / OPTION / "layout"

WIDTHS = [360, 390, 768, 1024, 1280, 1440]
MODES = ["light", "dark"]
HEIGHT = 900
LG_WIDTH = 1024
SMALL_TARGET_MAX_WIDTH = 768
MIN_TARGET_PX = 44
MAX_NOTE_DRIFT_PX = 160
SETTLE_MS = 600

LONG_TITLE_ID = "doc-7b144d47-89dc-486a-833c-494c9fd46d80"
PAGES = [
    ("list", "/", "list"),
    ("list-review", "/?filter=review", "list"),
    ("invoice", "/documents/doc-invoice-001", "detail"),
    ("report", "/documents/doc-report-001", "detail"),
    ("long-title", f"/documents/{LONG_TITLE_ID}", "detail"),
]

INTERACTIVE = (
    "a[href], button, input:not([type=hidden]), select, textarea, "
    "[role=button], [role=tab], [role=combobox], [role=menuitem], [role=menuitemradio], [role=switch]"
)

SMALL_TARGETS_JS = """
(minimum) => {
  const found = [];
  for (const element of document.querySelectorAll(%r)) {
    if (element.closest('[aria-hidden="true"], [inert]')) continue;
    if (element.getAttribute('tabindex') === '-1') continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
    if (style.display === 'inline' && element.tagName === 'A') continue; // inline text link
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;
    if (box.bottom < 0 || box.right < 0) continue;
    if (box.height >= minimum - 0.5 && box.width >= minimum - 0.5) continue;
    const label = (element.getAttribute('aria-label') || element.textContent || '').trim().slice(0, 40);
    found.push(`${element.tagName.toLowerCase()} "${label}" ${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  return found;
}
""" % INTERACTIVE

NOTES_JS = """
() => {
  const notes = [];
  for (const note of document.querySelectorAll('[data-note-id]')) {
    const id = note.getAttribute('data-note-id');
    const box = note.getBoundingClientRect();
    const anchor = document.querySelector(`[data-value-id="${id}"]`);
    notes.push({
      id,
      label: note.getAttribute('aria-label'),
      top: box.top + window.scrollY,
      bottom: box.bottom + window.scrollY,
      left: box.left,
      right: box.right,
      anchorTop: anchor ? anchor.getBoundingClientRect().top + window.scrollY : null,
      visible: getComputedStyle(note).visibility !== 'hidden',
    });
  }
  return notes;
}
"""


def find_free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def start_server(directory: Path, port: int) -> subprocess.Popen:
    server = subprocess.Popen(
        [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "--directory", str(directory)],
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


class Checker:
    def __init__(self, base_url: str):
        self.base_url = base_url
        self.problems: list[str] = []
        self.screenshots = 0
        self.small_target_count = 0

    def fail(self, label: str, message: str) -> None:
        self.problems.append(f"[{label}] {message}")

    def open(self, page: Page, label: str, mode: str, path: str, kind: str) -> None:
        page.goto(f"{self.base_url}/app.html?mode={mode}&path={path.replace('?', '%3F').replace('&', '%26')}")
        if kind == "list":
            page.wait_for_selector('main a[href^="/documents/"]', timeout=8000)
        else:
            page.wait_for_selector('pre[aria-label="Parsed document text"]', timeout=8000)
        page.wait_for_timeout(SETTLE_MS)

    def shot(self, page: Page, name: str) -> None:
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(OUT_DIR / f"{name}.png"), full_page=True)
        self.screenshots += 1

    def check_overflow(self, page: Page, label: str) -> None:
        overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        if overflow > 0:
            self.fail(label, f"page scrolls horizontally by {overflow}px")

    def check_small_targets(self, page: Page, label: str, width: int) -> None:
        if width > SMALL_TARGET_MAX_WIDTH:
            return
        for small in page.evaluate(SMALL_TARGETS_JS, MIN_TARGET_PX):
            self.small_target_count += 1
            self.fail(label, f"interactive element under {MIN_TARGET_PX}px: {small}")

    def check_notes(self, page: Page, label: str, width: int) -> None:
        if width < LG_WIDTH:
            return
        notes = [note for note in page.evaluate(NOTES_JS) if note["visible"]]
        if not notes:
            self.fail(label, "no margin notes found on a document page")
            return
        for index, first in enumerate(notes):
            for second in notes[index + 1 :]:
                horizontal = first["left"] < second["right"] - 0.5 and second["left"] < first["right"] - 0.5
                vertical = first["top"] < second["bottom"] - 0.5 and second["top"] < first["bottom"] - 0.5
                if horizontal and vertical:
                    self.fail(label, f"margin notes overlap: {first['label']} and {second['label']}")
        for note in notes:
            if note["anchorTop"] is None:
                continue  # a value without a quote sits in the "Not in the document" group
            drift = abs(note["top"] - note["anchorTop"])
            if drift > MAX_NOTE_DRIFT_PX:
                self.fail(label, f"note {note['label']} is {round(drift)}px from its quote (max {MAX_NOTE_DRIFT_PX})")

    def check_all(self, page: Page, label: str, width: int, with_notes: bool) -> None:
        self.check_overflow(page, label)
        self.check_small_targets(page, label, width)
        if with_notes:
            self.check_notes(page, label, width)

    def run_page(self, page: Page, mode: str, width: int, name: str, path: str, kind: str) -> None:
        label = f"{name} {width} {mode}"
        self.open(page, label, mode, path, kind)
        self.check_all(page, label, width, with_notes=kind == "detail")
        self.shot(page, f"{name}-{width}-{mode}")

    def run_selected_note(self, page: Page, mode: str, width: int) -> None:
        """Invoice with Total amount selected: the selected note grows, and the others must still not overlap."""
        label = f"invoice-selected {width} {mode}"
        self.open(page, label, mode, "/documents/doc-invoice-001", "detail")
        page.get_by_role("button", name="Show Total amount in the document text").click()
        page.wait_for_timeout(SETTLE_MS)
        self.check_all(page, label, width, with_notes=True)
        self.shot(page, f"invoice-selected-{width}-{mode}")

    def run_review_dialog(self, page: Page, mode: str, width: int) -> None:
        label = f"review-dialog {width} {mode}"
        self.open(page, label, mode, "/documents/doc-invoice-001", "detail")
        page.evaluate("window.dispatchEvent(new CustomEvent('proto:scene', { detail: 'review-dialog' }))")
        try:
            page.get_by_role("dialog").wait_for(state="visible", timeout=5000)
        except Exception:
            self.fail(label, "the review dialog did not open")
            return
        page.wait_for_timeout(SETTLE_MS)
        self.check_all(page, label, width, with_notes=False)
        self.shot(page, f"review-dialog-{width}-{mode}")

    def run_tab_flow(self, page: Page, mode: str, width: int) -> None:
        """Below lg: the Values tab, then tap Total amount, which shows its quote on the Document tab."""
        label = f"invoice-values-tab {width} {mode}"
        self.open(page, label, mode, "/documents/doc-invoice-001", "detail")
        page.get_by_role("tab", name="Values").click()
        page.wait_for_timeout(SETTLE_MS)
        self.check_all(page, label, width, with_notes=False)
        self.shot(page, f"invoice-values-tab-{width}-{mode}")
        page.get_by_role("button", name="Show Total amount in the document text").click()
        page.wait_for_timeout(1200)
        self.check_all(page, f"invoice-total-in-document {width} {mode}", width, with_notes=False)
        self.shot(page, f"invoice-total-in-document-{width}-{mode}")


def attach_listeners(page: Page, checker: Checker, label: str) -> None:
    def on_console(message) -> None:
        text = message.text
        if message.type == "error":
            checker.fail(label, f"console error: {text}")
        if message.type == "warning" and ("route not found" in text or "[mock-api]" in text):
            checker.fail(label, f"mock API warning: {text}")

    page.on("console", on_console)
    page.on("pageerror", lambda error: checker.fail(label, f"page error: {error}"))


def run_width(browser, checker: Checker, width: int, mode: str) -> None:
    context = browser.new_context(viewport={"width": width, "height": HEIGHT}, color_scheme=mode)
    page = context.new_page()
    attach_listeners(page, checker, f"{width} {mode}")
    for name, path, kind in PAGES:
        checker.run_page(page, mode, width, name, path, kind)
    checker.run_review_dialog(page, mode, width)
    if width >= LG_WIDTH:
        checker.run_selected_note(page, mode, width)
    else:
        checker.run_tab_flow(page, mode, width)
    context.close()


def main() -> int:
    dist_dir = PROTOTYPES_DIR / "dist" / OPTION
    if not (dist_dir / "app.html").exists():
        print(f"{dist_dir} has no app.html. Run build.sh {OPTION} first.", file=sys.stderr)
        return 2
    port = find_free_port()
    server = start_server(dist_dir, port)
    checker = Checker(f"http://127.0.0.1:{port}")
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            for width in WIDTHS:
                for mode in MODES:
                    run_width(browser, checker, width, mode)
            browser.close()
    finally:
        server.kill()

    print(f"{OPTION} layout check: {checker.screenshots} screenshots in {OUT_DIR}")
    print(f"small targets: {checker.small_target_count}")
    for problem in checker.problems:
        print(f"  FAIL {problem}")
    print("FAILED" if checker.problems else "OK")
    return 1 if checker.problems else 0


if __name__ == "__main__":
    sys.exit(main())
