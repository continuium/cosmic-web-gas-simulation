"""Load the page, use the main controls, and force one bad GPU reading."""
import pathlib
from playwright.sync_api import sync_playwright

URL = (pathlib.Path(__file__).resolve().parent.parent / "index.html").as_uri() + "#small"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]

with sync_playwright() as p:
    page = p.chromium.launch(args=ARGS).new_page(viewport={"width": 640, "height": 360})
    errors, warnings = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: warnings.append(m.text) if "bad cells" in m.text else None)
    page.goto(URL)
    page.wait_for_timeout(14000)
    page.evaluate("new Promise(r => { const f = () => sync ? (stat.fill(0), verify(), r()) : setTimeout(f, 5); f(); })")
    assert warnings and "bad cells 0" in warnings[0], warnings
    assert page.evaluate("diagnose()").startswith("no bad cells")
    page.click("#lasso")
    page.mouse.click(320, 160)
    page.wait_for_timeout(8000)
    assert "Lasso level 1" in page.inner_text("#note")
    page.click("#pause")
    page.wait_for_timeout(1500)
    before = page.inner_text("#note")
    page.wait_for_timeout(2000)
    assert page.inner_text("#note") == before, "pause did not hold"
    for button in ("#view", "#dm", "#home", "#back"):
        page.click(button)
        page.wait_for_timeout(1500)
    assert page.is_hidden("#note")
    assert "unstable" not in page.inner_text("#info")
    assert not errors, errors
    print("PASS")
