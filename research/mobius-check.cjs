const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    let mode = "valid",
      chats = 0,
      decisions = 0;
    await page.route("**/v1/models", (route) =>
      route.fulfill({ json: { data: [{ id: "test-chat" }], models: [] } }),
    );
    await page.route("**/v1/chat/completions", (route) => {
      chats++;
      assert.equal(route.request().postDataJSON().model, "test-chat");
      return route.fulfill({
        json: {
          choices: [
            {
              finish_reason: "stop",
              message: { content: '["set",4,"background","light"]' },
            },
          ],
        },
      });
    });
    await page.route("**/v1/decisions", (route) => {
      decisions++;
      const { questions, state } = route.request().postDataJSON();
      assert.equal(typeof state, "string");
      if (mode === "offline")
        return route.fulfill({ status: 502, json: { error: "offline" } });
      const selected = {
        intent: "set",
        target: "w4",
        background: "dark",
        palette: "ocean",
        start: "Mar",
        end: "Jun",
      };
      const answers = {};
      for (const [name, q] of Object.entries(questions)) {
        const choice = selected[name] || "unchanged";
        const p = mode === "uncertain" && name === "start" ? 0.62 : 0.98;
        const keys = Object.keys(q.criteria);
        answers[name] = {
          choice,
          probabilities: Object.fromEntries(
            keys.map((k) => [
              k,
              k === choice ? p : (1 - p) / (keys.length - 1),
            ]),
          ),
        };
      }
      if (mode === "malformed") delete answers.end;
      return route.fulfill({ json: { answers } });
    });
    await page.goto(process.env.MOSAIC_TEST_URL || "http://127.0.0.1:8765/");
    await page.waitForFunction(() => model === "test-chat");
    async function submit(protocol) {
      const id = await page.evaluate((p) => {
        $("reset").click();
        $("protocol").value = p;
        return historyRuns[0]?.id || "";
      }, protocol);
      await page.fill(
        "#promptBox",
        mode === "valid"
          ? "Make widget 4 dark, ocean palette, March through June"
          : "Give widget 4 a light background",
      );
      await page.press("#promptBox", "Enter");
      await page.waitForFunction(
        (id) => !controller && historyRuns[0]?.id && historyRuns[0].id !== id,
        id,
      );
      return page.evaluate(() => [
        historyRuns[0],
        state.widgets[3],
        project(state.widgets[3]).labels,
      ]);
    }
    const [run, w, labels] = await submit("mobius");
    assert.equal(run.status, "Applied", run.error);
    assert.deepEqual(labels, ["Mar", "Apr", "May", "Jun"]);
    assert.equal(w.style.background, "dark");
    assert.equal(w.style.palette, "ocean");
    assert.equal(decisions, 1);
    assert.equal(chats, 0);
    for (mode of ["offline", "uncertain", "malformed"]) {
      const [r, widget] = await submit("mobius");
      assert.ok(r.fallback);
      assert.deepEqual(widget.style, { background: "light" });
    }
    const [r, widget] = await submit("mobius-only");
    assert.equal(r.status, "Failed");
    assert.ok(!widget.style?.background);
    assert.equal(chats, 3);
    console.log(
      "MOBIUS batch, fallback, atomic validation and isolated mode passed.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
