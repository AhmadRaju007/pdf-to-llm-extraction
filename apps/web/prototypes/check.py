"""Smoke-checks one built prototype option in a real browser.

Usage: ~/.cache/lomi-ui-e2e/venv/bin/python apps/web/prototypes/check.py <option>

Serves prototypes/dist/<option>/ on a free port, opens index.html at 1280x900 and 400x860 in light
and dark, clicks through the screen sizes, the mode toggle and every scene, and saves screenshots to
docs/ui/prototypes/<option>/. Exits 1 on any console error or page error (outer page or frame), any
"route not found" warning from the mock API, or horizontal page scroll at 400 px.
"""

import re
import socket
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

PROTOTYPES_DIR = Path(__file__).resolve().parent
REPO_ROOT = PROTOTYPES_DIR.parents[2]

VIEWPORTS = [("1280", {"width": 1280, "height": 900}), ("400", {"width": 400, "height": 860})]
COLOR_SCHEMES = ["light", "dark"]
SCENES = [
    "Documents",
    "Invoice v2",
    "Older version",
    "Lease corrected",
    "Market report gap",
    "Rejected quote",
    "Parse warning",
    "Failed",
    "Extracting",
    "Review dialog",
    "Approve with toast",
]
SETTLE_MS = 700
TOAST_SETTLE_MS = 800
TOAST_TEXT = "Saved review for Total amount."


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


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


class Run:
    """Collects problems and screenshots for one browser context."""

    def __init__(self, page: Page, label: str, out_dir: Path, is_phone_width: bool):
        self.page = page
        self.label = label
        self.out_dir = out_dir
        self.is_phone_width = is_phone_width
        self.problems: list[str] = []
        self.screenshots = 0
        page.on("console", self.on_console)
        page.on("pageerror", lambda error: self.problems.append(f"[{label}] page error: {error}"))

    def on_console(self, message) -> None:
        text = message.text
        if message.type == "error":
            self.problems.append(f"[{self.label}] console error: {text}")
        if message.type == "warning" and ("route not found" in text or "[mock-api]" in text):
            self.problems.append(f"[{self.label}] mock API warning: {text}")

    def frame(self):
        return self.page.frame_locator("iframe")

    def click(self, name: str) -> None:
        self.page.get_by_role("button", name=name, exact=True).click()
        self.page.wait_for_timeout(SETTLE_MS)
        self.check_no_horizontal_scroll(name)

    def check_no_horizontal_scroll(self, step: str) -> None:
        if not self.is_phone_width:
            return
        overflow = self.page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        if overflow > 0:
            self.problems.append(f"[{self.label}] outer page scrolls horizontally by {overflow}px after '{step}'")

    def shot(self, name: str) -> None:
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(self.out_dir / f"{self.label}__{slug(name)}.png"), full_page=True)
        self.screenshots += 1

    def expect_visible(self, description: str, locator) -> None:
        try:
            locator.wait_for(state="visible", timeout=5000)
        except Exception:
            self.problems.append(f"[{self.label}] expected to see: {description}")


def run_context(browser, base_url: str, viewport_name: str, viewport: dict, scheme: str, out_dir: Path) -> Run:
    label = f"{viewport_name}-{scheme}"
    context = browser.new_context(viewport=viewport, color_scheme=scheme)
    # The outer page loads Google Fonts; answer with nothing so an offline machine logs no errors.
    context.route("**/fonts.googleapis.com/**", lambda route: route.fulfill(status=200, content_type="text/css", body=""))
    context.route("**/fonts.gstatic.com/**", lambda route: route.fulfill(status=200, body=""))
    page = context.new_page()
    run = Run(page, label, out_dir, is_phone_width=viewport["width"] <= 480)

    page.goto(f"{base_url}/index.html")
    run.expect_visible("Total amount in the frame", run.frame().get_by_text("Total amount").first)
    page.wait_for_timeout(SETTLE_MS)
    run.check_no_horizontal_scroll("load")
    run.shot("initial-invoice")

    for device in ["Tablet", "Phone", "Desktop"]:
        run.click(device)
        run.shot(f"device-{device}")
    run.click("Phone" if run.is_phone_width else "Desktop")

    for scene in SCENES:
        if scene == "Approve with toast":
            run.click("Invoice v2")
            run.shot("before-approve")
        run.click(scene)
        if scene == "Review dialog":
            run.expect_visible("the review dialog", run.frame().get_by_role("dialog"))
        if scene == "Approve with toast":
            run.expect_visible(f"toast '{TOAST_TEXT}'", run.frame().get_by_text(TOAST_TEXT).first)
            total = run.frame().locator('[aria-label="Total amount"]')
            run.expect_visible("Approved badge on Total amount", total.get_by_text("Approved").first)
            page.wait_for_timeout(TOAST_SETTLE_MS)
        run.shot(scene)

    opposite = "Dark" if scheme == "light" else "Light"
    run.click(opposite)
    frame_is_dark = page.frame_locator("iframe").locator("html").evaluate("element => element.classList.contains('dark')")
    if frame_is_dark != (opposite == "Dark"):
        run.problems.append(f"[{label}] the {opposite} button did not change the frame mode")
    run.shot(f"mode-{opposite}")

    context.close()
    return run


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: check.py <option>", file=sys.stderr)
        return 2
    option = sys.argv[1]
    dist_dir = PROTOTYPES_DIR / "dist" / option
    if not (dist_dir / "index.html").exists() or not (dist_dir / "app.html").exists():
        print(f"{dist_dir} has no index.html and app.html. Run build.sh {option} first.", file=sys.stderr)
        return 2

    out_dir = REPO_ROOT / "docs" / "ui" / "prototypes" / option
    port = find_free_port()
    server = start_server(dist_dir, port)
    runs: list[Run] = []
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            for viewport_name, viewport in VIEWPORTS:
                for scheme in COLOR_SCHEMES:
                    runs.append(run_context(browser, f"http://127.0.0.1:{port}", viewport_name, viewport, scheme, out_dir))
            browser.close()
    finally:
        server.kill()

    problems = [problem for run in runs for problem in run.problems]
    screenshots = sum(run.screenshots for run in runs)
    print(f"{option}: {len(runs)} runs, {screenshots} screenshots in {out_dir}")
    for problem in problems:
        print(f"  FAIL {problem}")
    print("FAILED" if problems else "OK")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
