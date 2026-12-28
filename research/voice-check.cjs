const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

async function main() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({hasTouch:true});
    const errors = [];
    const decisions = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.addInitScript(() => {
      window.SpeechRecognition = undefined;
      window.webkitSpeechRecognition = class {
        start() {
          window.testRecognition = this;
          this.onstart();
        }
        stop() { this.onend(); }
        abort() { this.onend(); }
        result(transcript, isFinal) {
          this.onresult({results: [Object.assign([{transcript}], {isFinal})]});
        }
      };
      localStorage.mosaicProtocol = "hybrid";
    });
    await page.route(/\/v1\/models$/, route => route.fulfill({json:
      new URL(route.request().url()).pathname === "/api/v1/models" ? {models: [
        {type: "llm", key: "test-chat", loaded_instances: [{id: "test-chat"}]},
        {type: "decision", key: "julia-1", loaded_instances: [{id: "julia-1"}]},
      ]} : {data: [{id: "test-chat"}, {id: "julia-1"}]},
    }));
    await page.route("**/v1/systemone", route => {
      decisions.push(route.request().postDataJSON());
      return route.fulfill({json: {answers: {edit: {
        choice: "edit_0", probabilities: {edit_0: 0.99, fallback: 0.01},
      }}}});
    });
    await page.goto("http://127.0.0.1:8765/");
    await page.waitForFunction(() => !!model && decisionModel === "julia-1");
    const prompt = page.getByRole("textbox", {name: "Dashboard prompt"});
    const speak = page.getByRole("button", {name: "Hold to speak", exact: true});
    const voiceSubmit = page.getByRole("checkbox", {name: "Send after speaking"});
    const command = "Give all widgets a dark background";
    const capture = async (text, final) => page.evaluate(({text, final}) => {
      window.testRecognition.result(text, final);
    }, {text, final});

    await prompt.fill("Existing draft");
    await speak.hover();
    await page.mouse.down();
    await capture("Interim text", false);
    assert.equal(await prompt.inputValue(), "Interim text");
    await page.evaluate(() => {
      window.testRecognition.onerror({error: "not-allowed"});
      window.testRecognition.onend();
    });
    await page.mouse.up();
    assert.equal(await prompt.inputValue(), "Existing draft");
    assert.match(await page.locator("#voiceStatus").innerText(), /Microphone access was blocked/);
    assert.equal(decisions.length, 0);

    await speak.hover();
    await page.mouse.down();
    await capture(command, true);
    assert.equal(decisions.length, 0);
    await page.mouse.move(1,1);
    await page.mouse.up();
    await page.waitForFunction(() => historyRuns[0]?.status === "Applied");
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0].model, "julia-1");
    assert.equal(decisions[0].state, command);
    assert.equal(await page.locator('article[data-background="dark"]').count(), 6);
    assert.equal(await prompt.inputValue(), "");

    await voiceSubmit.uncheck();
    await speak.hover();
    await page.mouse.down();
    await capture("Make widget 4", true);
    await page.evaluate(() => window.testRecognition.onend());
    await page.waitForFunction(()=>speechSession && !speechSession.restart);
    await capture("full width", true);
    await page.mouse.up();
    assert.equal(await prompt.inputValue(), "Make widget 4 full width");
    await speak.focus();
    await page.keyboard.down("Space");
    await capture("Keyboard test",true);
    await page.keyboard.up("Space");
    assert.equal(await prompt.inputValue(),"Keyboard test");
    assert.equal(decisions.length, 1);
    await page.setViewportSize({width:390,height:840});
    await speak.scrollIntoViewIfNeeded();
    const box=await speak.boundingBox();
    const client=await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:box.x+10,y:box.y+10}]});
    await capture("Touch test",true);
    assert.equal(await page.locator("#speak").getAttribute("aria-pressed"),"true");
    await client.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await page.waitForFunction(()=>!speechSession);
    assert.equal(await prompt.inputValue(),"Touch test");
    await page.reload();
    assert.equal(await voiceSubmit.isChecked(), false);
    assert.deepEqual(errors, []);
    console.log("Voice review, auto-submit through Hybrid, microphone errors, and preference persistence passed.");
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
