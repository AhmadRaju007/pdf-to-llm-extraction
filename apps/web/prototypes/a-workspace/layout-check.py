"""Layout check for the Workspace prototype.

Usage: ~/.cache/lomi-ui-e2e/venv/bin/python apps/web/prototypes/a-workspace/layout-check.py

Serves prototypes/dist/a-workspace/ over http, opens app.html directly at 360, 390, 768, 1024, 1280 and 1440
in light and dark, on the list, the "needs review" list, the invoice, the market report, the long-title
document and with the review dialog open (plus the phone Document tab and the approve toast). Fails on:
  - horizontal page scroll (the document, and the main area, which scrolls on its own),
  - console or page errors,
  - at widths <= 768, visible interactive elements under 44 px (inline text links are not counted).
Screenshots go to docs/ui/prototypes/a-workspace/layout/.
"""

import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import quote

from playwright.sync_api import Page, sync_playwright

OPTION = "a-workspace"
REPO_ROOT = Path(__file__).resolve().parents[4]
DIST_DIR = REPO_ROOT / "apps" / "web" / "prototypes" / "dist" / OPTION
OUT_DIR = REPO_ROOT / "docs" / "ui" / "prototypes" / OPTION / "layout"

WIDTHS = [360, 390, 768, 1024, 1280, 1440]
HEIGHT = 900
MODES = ["light", "dark"]
SMALL_TARGET_MAX_WIDTH = 768
MIN_TARGET_PX = 44
TOLERANCE_PX = 0.5
SETTLE_MS = 700

INVOICE = "/documents/doc-invoice-001"
SCENARIOS = [
    {"name": "list", "path": "/", "action": None},
    {"name": "list-review", "path": "/?filter=review", "action": None},
    {"name": "detail-invoice", "path": INVOICE, "action": None},
    {"name": "detail-invoice-selected", "path": INVOICE, "action": "select-total"},
    {"name": "detail-report", "path": "/documents/doc-report-001", "action": None},
    {"name": "detail-long-title", "path": "/documents/doc-7b144d47-89dc-486a-833c-494c9fd46d80", "action": None},
    {"name": "list-long-title-failed", "path": "/?filter=failed", "action": None},
    {"name": "review-dialog", "path": INVOICE, "action": "review-dialog"},
    {"name": "approve-toast", "path": INVOICE, "action": "approve-toast"},
]

INTERACTIVE_SELECTOR = ", ".join(
    [
        "a[href]",
        "button",
        "input:not([type=hidden])",
        "select",
        "textarea",
        "[role=button]",
        "[role=tab]",
        "[role=combobox]",
        "[role=menuitem]",
        "[role=menuitemradio]",
        "[role=option]",
        '[tabindex]:not([tabindex="-1"])',
    ]
)

# Returns "tag.class WxH text" for every visible interactive element smaller than the minimum.
SMALL_TARGETS_SCRIPT = """
([selector, minimum, tolerance]) => {
  const small = [];
  for (const element of document.querySelectorAll(selector)) {
    if (element.closest('[aria-hidden="true"]') || element.closest('[data-slot="scroll-area-viewport"]') === element) continue;
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none' || style.display === 'inline') continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (element.classList.contains('sr-only')) continue;
    if (rect.width >= minimum - tolerance && rect.height >= minimum - tolerance) continue;
    const label = (element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
    small.push(`${element.tagName.toLowerCase()} "${label}" ${Math.round(rect.width)}x${Math.round(rect.height)}`);
  }
  return small;
}
"""

OVERFLOW_SCRIPT = """
() => {
  const root = document.documentElement;
  const main = document.querySelector('main');
  return {
    page: root.scrollWidth - root.clientWidth,
    main: main ? main.scrollWidth - main.clientWidth : 0,
  };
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


def run_action(page: Page, action: str | None) -> None:
    total_row = page.locator('[aria-label="Total amount"]').first
    if action:
        total_row.wait_for(state="visible", timeout=8000)
        page.wait_for_timeout(300)
    if action == "select-total":
        total_row.get_by_text("Total amount", exact=True).click()
    if action in ("review-dialog", "approve-toast"):
        page.evaluate("name => window.dispatchEvent(new CustomEvent('proto:scene', { detail: name }))", action)
    if action == "review-dialog":
        page.get_by_role("dialog").wait_for(state="visible", timeout=8000)
    if action == "approve-toast":
        page.get_by_text("Saved review for Total amount.").first.wait_for(state="visible", timeout=8000)


def check_scenario(page: Page, base_url: str, width: int, mode: str, scenario: dict, problems: list[str]) -> None:
    label = f"{width}-{mode}-{scenario['name']}"
    page.goto(f"{base_url}/app.html?mode={mode}&path={quote(scenario['path'], safe='')}")
    page.locator("h1").first.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(SETTLE_MS)
    try:
        run_action(page, scenario["action"])
    except Exception as error:
        problems.append(f"[{label}] scenario step failed: {str(error).splitlines()[0]}")
    page.wait_for_timeout(SETTLE_MS)

    overflow = page.evaluate(OVERFLOW_SCRIPT)
    if overflow["page"] > 0:
        problems.append(f"[{label}] page scrolls horizontally by {overflow['page']}px")
    if overflow["main"] > 0:
        problems.append(f"[{label}] main area scrolls horizontally by {overflow['main']}px")
    if width <= SMALL_TARGET_MAX_WIDTH:
        for target in page.evaluate(SMALL_TARGETS_SCRIPT, [INTERACTIVE_SELECTOR, MIN_TARGET_PX, TOLERANCE_PX]):
            problems.append(f"[{label}] target under {MIN_TARGET_PX}px: {target}")
    page.screenshot(path=str(OUT_DIR / f"{label}.png"))


def main() -> int:
    if not (DIST_DIR / "app.html").exists():
        print(f"{DIST_DIR}/app.html is missing. Run: bash apps/web/prototypes/build.sh {OPTION}", file=sys.stderr)
        return 2
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    port = find_free_port()
    server = start_server(DIST_DIR, port)
    problems: list[str] = []
    checked = 0
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            for width in WIDTHS:
                for mode in MODES:
                    context = browser.new_context(viewport={"width": width, "height": HEIGHT}, color_scheme=mode)
                    for scenario in SCENARIOS:
                        page = context.new_page()
                        label = f"{width}-{mode}-{scenario['name']}"
                        page.on("console", lambda message, label=label: problems.append(f"[{label}] console error: {message.text}") if message.type == "error" else None)
                        page.on("pageerror", lambda error, label=label: problems.append(f"[{label}] page error: {error}"))
                        check_scenario(page, f"http://127.0.0.1:{port}", width, mode, scenario, problems)
                        checked += 1
                        page.close()
                    context.close()
            browser.close()
    finally:
        server.kill()

    print(f"{OPTION}: {checked} pages checked, screenshots in {OUT_DIR}")
    for problem in problems:
        print(f"  FAIL {problem}")
    print("FAILED" if problems else "OK")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
