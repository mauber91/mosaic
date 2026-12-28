const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

async function main() {
  const live = process.argv.includes("--live");
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const chat = "other-local-chat";
    const judge = "decision-instance";
    let loaded = false;
    let reply = "confident";
    let requests = [];
    if (!live) {
      await page.route("**/v1/models", route => route.fulfill({
        json: {data: [{id: chat}, {id: judge}]},
      }));
      await page.route("**/api/v1/models", route => route.fulfill({
        json: {models: [
          {type: "llm", key: chat, loaded_instances: [{id: chat}]},
          {type: "decision", key: judge, loaded_instances: loaded ? [{id: judge}] : []},
        ]},
      }));
      await page.route("**/v1/chat/completions", route => {
        requests.push(route.request().postDataJSON().model);
        return route.fulfill({json: {choices: [{
          finish_reason: "stop", message: {content: '["set","all","background","dark"]'},
        }]}});
      });
      await page.route("**/v1/systemone", route => {
        const body = route.request().postDataJSON();
        requests.push(body.model);
        assert.deepEqual(Object.keys(body.questions.edit.criteria), ["edit_0", "fallback"]);
        if (reply === "error") return route.fulfill({status: 503, json: {error: {message: "Unavailable"}}});
        const probability = reply === "confident" ? 0.97 : 0.54;
        return route.fulfill({json: {answers: {edit: {
          choice: "edit_0", probabilities: {edit_0: probability, fallback: 1 - probability},
        }}}});
      });
    }
    await page.goto(process.env.MOSAIC_TEST_URL || "http://127.0.0.1:8765/");
    await page.waitForFunction(() => !!model);
    await page.evaluate(() => {
      $("protocol").value = "hybrid";
      $("protocol").dispatchEvent(new Event("change"));
    });
    async function submit(prompt) {
      const previous = await page.evaluate(() => {
        $("reset").click();
        return historyRuns[0]?.id || "";
      });
      await page.fill("#promptBox", prompt);
      await page.press("#promptBox", "Enter");
      await page.waitForFunction(id => !controller && historyRuns[0] && historyRuns[0].id !== id, previous);
      const run = await page.evaluate(() => historyRuns[0]);
      assert.equal(run.prompt, prompt);
      assert.equal(run.status, "Applied", run.error);
      return run;
    }
    const darkCards = () => page.locator('article[data-background="dark"]').count();
    const basic = "Give all widgets a dark background";
    if (live) {
      const discovered = await page.evaluate(() => ({decisionModel, model}));
      const run = await submit(basic);
      assert.equal(await darkCards(), 6);
      console.log(JSON.stringify({discovered, fallback: run.fallback, total: run.total,
        attempts: run.attempts.map(({mode, result, elapsed, issue}) => ({mode, result, elapsed, issue}))}));
      const complex = await submit("Show widget 4 as a total above tiles with labels, values and shares");
      assert.ok(complex.attempts.some(attempt => attempt.mode === "Custom layout"));
      assert.ok(await page.locator(".tile").count() > 0);
      console.log("Custom layout used", complex.model, "in", Math.round(complex.total), "ms");
    } else {
      const missing = await submit(basic);
      assert.match(missing.fallback, /No loaded decision model/);
      assert.deepEqual(requests, [chat]);
      assert.equal(await darkCards(), 6);
      loaded = true;
      await page.reload();
      await page.waitForFunction(() => !!decisionModel);
      assert.equal(await page.inputValue("#protocol"), "hybrid");
      assert.equal(await page.locator('#models option[value="decision-instance"]').count(), 0);
      requests = [];
      const decision = await submit(basic);
      assert.deepEqual(requests, [judge]);
      assert.equal(decision.fallback, undefined);
      await page.click("#undo");
      assert.equal(await darkCards(), 0);
      for (reply of ["uncertain", "error"]) {
        requests = [];
        const fallback = await submit(basic);
        assert.deepEqual(requests, [judge, chat]);
        assert.ok(fallback.fallback);
        assert.equal(await darkCards(), 6);
      }
      requests = [];
      const compound = await submit("Give all widgets a dark background and keep the data");
      assert.match(compound.fallback, /regular model/);
      assert.deepEqual(requests, [chat]);
      console.log("Hybrid discovery, fallback to another chat model, decision edits, and Undo passed.");
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
