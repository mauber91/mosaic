// Run with --live to exercise the configured local chat model.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage();
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(process.env.MOSAIC_TEST_URL || "http://127.0.0.1:8765/");
    await page.waitForFunction(()=>!!model);
    await page.evaluate(async()=>{
      const check=(ok,msg)=>{if (!ok) throw Error(msg)};
      const warnings=[];
      const op=["set",4,"width",10,"radius",23,"padding",17,"precision",7,"palette","#133344, #772266"];
      apply(executeTool(op,"change colors and rename widget 4",[],s=>warnings.push(s)).next,undefined,op);
      check(warnings.length===1 && chartColors(state.widgets[3])[1]==="#772266","soft checks and custom palette");
      check($("grid").children[3].style.borderRadius==="23px","radius");
      const many=normalize({widgets:Array(16).fill(state.widgets[3])});
      apply(many);
      check($("grid").children.length===16,"large dashboard");
      const plan={view:"vega",mark:"line",interpolate:"step",title:"Activity",source:"workouts",value:"sum(workouts)",group:"day,category",detail:"category"};
      await renderVega(analytics.widget(plan));
      const bad=[{...plan,detail:"unknown"},{...plan,interpolate:"eval"}];
      for(const p of bad) {
        let failed=false;
        try{analytics.widget(p)}catch{failed=true}
        check(failed,"unsafe Vega");
      }
    });
    await page.reload();
    await page.click("#versions");
    await page.locator("#versionsList button").first().click();
    assert.deepEqual(await page.evaluate(()=>[state.widgets.length,state.widgets[3].width,state.widgets[3].options.precision]),[6,10,"7"]);
    await page.click("#undo");
    assert.equal(await page.locator("#grid article").count(),16);
    await page.click("#reset");
    const design={controls:["search","minimum","sort"],layout:"cards",columns:2,sections:["count","items"],fields:["label","value","bar"]};
    await page.evaluate(plan=>{
      const w=state.widgets[3];
      let rejected=false;
      try{validateComponent(w,{...plan,script:"alert(1)"})}catch{rejected=true}
      if(!rejected)throw Error("script accepted");
      const test={...w,component:plan,labels:["</script><img src=x>",...w.labels.slice(1)]};
      window.review=previewComponent(test);
    },design);
    const preview=page.frameLocator("#preview iframe");
    assert.equal(await preview.locator("article").first().innerText().then(t=>t.includes("</script>")),true);
    assert.equal(await preview.locator("img").count(),0);
    assert.equal(await preview.locator("body").evaluate(()=>{try{return !!parent.document}catch{return false}}),false);
    await page.click('#preview button[value="cancel"]');
    assert.equal(await page.evaluate(()=>window.review),false);
    const live=process.argv.includes("--live");
    if (!live) await page.evaluate(plan=>{
      window.original=completion;
      const replies=['"compose",4]',JSON.stringify({sections:[],fields:[],columns:1}),JSON.stringify(plan)];
      completion=async(body,signal,a)=>{a.raw=replies.shift();a.finish="stop"};
    },design);
    await page.evaluate(()=>$("protocol").value="hybrid");
    await page.fill("#promptBox","Turn widget 4 into an interactive explorer with a search box and a minimum value slider.");
    await page.press("#promptBox","Enter");
    await page.waitForFunction(()=>$("preview").open || (!controller && historyRuns.length));
    console.log(await page.evaluate(()=>(activeRun || historyRuns[0])?.attempts.map(a=>[a.mode,a.raw.slice(0,180)])));
    assert.equal(await page.isVisible("#preview"),true);
    await preview.locator('input[type="search"]').fill("Mar");
    assert.equal(await preview.locator("article").count(),1);
    await preview.locator('input[type="search"]').fill("");
    await preview.locator('input[type="range"]').press("End");
    assert.equal(await preview.locator("article").count(),1);
    await page.click('#preview button[value="apply"]');
    await page.waitForFunction(()=>!controller);
    console.log("Time before review",await page.evaluate(()=>Math.round(historyRuns[0].steps.filter(s=>s.name!=="Review preview").reduce((n,s)=>n+s.time,0))));
    await page.reload();
    await page.frameLocator("#grid iframe").locator("article").first().waitFor();
    assert.equal(await page.frameLocator("#grid iframe").locator("article").count(),6);
    await page.click("#versions");
    await page.locator("#versionsList button").first().click();
    assert.equal(await page.locator("#grid iframe").count(),0);
    assert.deepEqual(errors,[]);
    console.log("Versions, relaxed styles, Vega, sandbox isolation, preview and restore passed.");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
