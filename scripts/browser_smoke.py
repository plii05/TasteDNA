"""Run only against an ephemeral local CI stack or a generated standalone file."""
import json
import re
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
RELEASE = json.loads((ROOT / "lib/release.json").read_bytes())


def inspect_page(browser, width, standalone):
    errors = []
    context = browser.new_context(viewport={"width": width, "height": 844},
                                  locale="zh-CN", accept_downloads=True)
    page = context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    origin = (ROOT / "offline/TasteDNA.html").as_uri() if standalone else "http://127.0.0.1:8000/"
    page.goto(origin + "#community", wait_until="domcontentloaded")
    picks = page.locator(".c48-grid button")
    picks.first.wait_for(timeout=40000)
    for i in range(3):
        picks.nth(i).click()
    page.get_by_role("button", name=re.compile("生成选图码|Share code")).click()
    expect(page.locator(".c48-modal input[readonly]")).to_have_value(re.compile("^TD48:"))
    page.keyboard.press("Escape")
    expect(page.locator(".c48-modal")).to_have_count(0)
    page.locator("button.tools49").click()
    menu = page.locator(".all49")
    menu.locator('input[type="search"]').fill("community")
    expect(menu.locator(".links49 button")).to_have_count(1)
    desk = menu.locator(".release50")
    expect(desk.locator("summary")).to_contain_text(RELEASE["version"])
    desk.locator("summary").click()
    desk.locator('button[type="button"]').click()
    status = "单文件离线版|Standalone offline" if standalone else "608"
    expect(desk.locator('[role="status"]').first).to_have_text(re.compile(status), timeout=20000)
    for field in desk.locator("fieldset").all():
        field.locator("select").first.select_option("4")
        field.locator("select").last.select_option("under2")
    desk.locator('[name="consent"]').check()
    with page.expect_download() as result:
        desk.locator('button[type="submit"]').click()
    feedback = json.loads(result.value.path().read_bytes())
    assert len(feedback["tasks"]) == 5 and feedback["version"] == RELEASE["version"]
    assert RELEASE["version"] in result.value.suggested_filename
    # Only synthetic exports are used. Check import, version selection, privacy
    # and all-or-nothing conflict handling on mobile and desktop.
    panel = menu.locator(".trial-report")
    panel.locator("summary").click()
    picker = panel.locator('input[type="file"]')

    def entry(name, row):
        return {"name": name + ".json", "mimeType": "application/json",
                "buffer": json.dumps(row).encode()}

    old = dict(feedback, version="5.0.0-rc.1", id="b" * 32, returning=True)
    picker.set_input_files([entry("past", old), entry("current", feedback), entry("copy", old)])
    scope = panel.locator("select")
    expect(scope).to_have_value(RELEASE["version"])
    scope.select_option(old["version"])
    expect(panel.locator("tbody tr")).to_have_count(5)
    expect(panel.locator("tbody tr").first).to_contain_text("100%")
    scope.select_option(value="")
    with page.expect_download() as summary_download:
        panel.locator("button").first.click()
    raw = summary_download.value.path().read_bytes()
    report = json.loads(raw)
    assert report["samples"] == 2 and report["duplicates"] == 1
    assert report["byVersion"][old["version"]]["reportedReturn"] == 1
    assert old["id"].encode() not in raw and feedback["id"].encode() not in raw
    picker.set_input_files([entry("past", old), entry("conflict", dict(old, returning=False))])
    expect(panel.locator('[role="status"]')).to_contain_text(re.compile("冲突|Conflicting"))
    expect(scope).to_have_count(0)
    panel.locator("summary").click()
    if not standalone and width == 390:
        menu.get_by_role("button", name=re.compile("查看离线包大小|Check offline size")).click()
        menu.get_by_role("button", name=re.compile("确认下载|^Download ·")).click()
        menu.get_by_role("button", name=re.compile("移除离线包|Remove offline kit")).wait_for(timeout=180000)
        page.evaluate("async () => { await navigator.serviceWorker.ready }")
        context.set_offline(True)
        page.reload(wait_until="domcontentloaded")
        picks.first.wait_for(timeout=30000)
        expect(page.locator('meta[name="tastedna-server"]')).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
    # A global nav rule once put the trial tabs on top of the rating buttons.
    page.keyboard.press("Escape")
    page.goto(origin + "#trial", wait_until="domcontentloaded")
    trial = page.locator(".trial50")
    trial.locator(".t50-action").first.click()
    page.locator(".return50 button").first.click()
    for n in range(5):
        score = trial.locator(".t50-scores button").nth(2)
        score.click()
        expect(score).to_have_attribute("aria-pressed", "true")
        if n:
            trial.locator("select").select_option("incomplete")
        else:
            expect(trial.locator("select")).to_have_value("under2")
        if n < 4:
            trial.locator(".t50-next").click()
    export = trial.locator(".t50-export")
    expect(export.locator("button")).to_be_disabled()
    export.locator("input").last.check()
    with page.expect_download() as download:
        export.locator("button").click()
    sample = json.loads(download.value.path().read_bytes())
    assert sample["version"] == RELEASE["version"] and sample["version"] in download.value.suggested_filename
    assert len(sample["tasks"]) == 5 and all(x["rating"] == 3 for x in sample["tasks"])
    assert not errors, errors
    context.close()
    print("Passed", width, "offline file" if standalone else "stack")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for width in (1440, 390):
            inspect_page(browser, width, "--standalone" in sys.argv)
        browser.close()
