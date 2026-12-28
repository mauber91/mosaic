// Browser regression checks for the shared tool layer. No inference requests.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage();
    await page.goto("http://127.0.0.1:8765/");
    await page.waitForFunction(()=>model.includes("inkling"));
    await page.locator("#runs summary").first().click();
    await page.selectOption("#protocol","native");
    await page.reload();
    assert.equal(await page.inputValue("#protocol"),"native");
    await page.evaluate(()=>{
      const check=(ok,label)=>{if(!ok)throw Error(label)};
      const original = JSON.stringify(state);
      const palettePrompt = "Use the ocean palette for all the widgets";
      const paletteCommand = ["set","all","palette","ocean"];
      for (const q of ["play pallet to the entire dashboard to any that of your choosing",
        "Give the whole dashboard an ocean palette", "Use ocean throughout", "Use ocean everywhere"]) {
        const edit=executeTool(paletteCommand,q);
        check(edit.next.widgets.every(w=>w.style.palette==="ocean"),q);
      }
      const tableHeader = document.querySelector("th");
      const originalHeaderColor = getComputedStyle(tableHeader).backgroundColor;
      const paletteEdit = executeTool(paletteCommand,palettePrompt);
      apply(paletteEdit.next,undefined,paletteCommand);
      check(state.widgets.every(w=>w.style.palette==="ocean"),"palette applied to every widget");
      check(getComputedStyle(tableHeader).backgroundColor!==originalHeaderColor,"table header shows palette");
      check(normalize(JSON.parse(localStorage.mosaic)).widgets.at(-1).style.palette==="ocean","table palette persists");
      $("undo").click();
      check(JSON.stringify(state)===original,"palette undo");
      const customBackground = ["set","all","background","#E4D8A8"];
      const customEdit = executeTool(customBackground,"Give all widgets a muted yellow background");
      apply(customEdit.next,undefined,customBackground);
      check(state.widgets.every(w=>w.style.background==="#e4d8a8"),"custom background applied to all widgets");
      check(describeWidget(6).backgroundHex==="#e4d8a8","custom background read");
      check(normalize(JSON.parse(localStorage.mosaic)).widgets[0].style.background==="#e4d8a8","custom background persists");
      const darkCustom = ["set",4,"background","#101c32"];
      apply(executeTool(darkCustom,"Set the background of widget 4 to #101c32").next,undefined,darkCustom);
      const matched = executeTool(["set","all","background","@4.background"],"Match all backgrounds to widget 4");
      check(matched.next.widgets.every(w=>w.style.background==="#101c32"),"copy custom background");
      const card = document.getElementById("grid").children[3];
      check(card.dataset.tone==="dark" && card.style.getPropertyValue("--widget-text")==="#ffffff","text contrast for dark custom color");
      $("undo").click();
      $("undo").click();
      check(JSON.stringify(state)===original,"custom background undo");
      state=editDashboard(["dashboard","fitness"],"fitness dashboard");
      state.widgets.push({...makeChart("bar","spending","country"),style:{background:"dark",palette:"ocean"}});
      render();
      const previous=JSON.stringify(state);
      const copy='give all widgets the same background as the "spend by country" one';
      const op=["set","all","background","@4.background"];
      const native=nativeCommand({function:{name:"setProperties",arguments:JSON.stringify({
        targets:"all",properties:{background:"@4.background"}})}});
      check(JSON.stringify(op)===JSON.stringify(native),"protocol parity");
      const result=executeTool(op,copy);
      check(JSON.stringify(state)===previous,"premature change");
      apply(result.next);
      check(document.querySelectorAll('article[data-background=dark]').length===4,"render");
      $("undo").click();
      check(JSON.stringify(state)===previous,"undo");
      const defaults=executeTool(["set","all","background","@1.background"],"Match all backgrounds to widget 1");
      check(!defaults.next.widgets[3].style.background && defaults.next.widgets[3].style.palette==="ocean","default");
      check(executeTool(["get",3,"data"],"").result[3].data.groups.length===3,"grouped data");
      check(executeTool(["list"],"").result.length===4,"inventory");
      check(executeTool(["remove",[1,3]],"remove widgets 1 and 3").next.widgets.length===2,"remove");
      check(executeTool(["set","charts","font","mono"],"mono font for all charts").next.widgets.every(w=>w.style.font==="mono"),"chart selector");
      for (const [cmd,q] of [
        [["remove","all"],"remove all widgets"],
        [["remove","1,2"],"remove widget 1"],
        [paletteCommand,"Use ocean on widget 1"],
        [paletteCommand,"Give chart 2 the ocean palette"],
        [paletteCommand,"Use ocean everywhere except the trend"],
        [["set","all","background","@99.background"],copy],
        [["set","all","background","dark"],copy],
        [["set","1,2","width",6],"resize widgets 1 and 3"],
        [["set","all","font","mono","values","bad"],"all widgets"],
        [["get",5,"data"],""],[["get",1,"constructor"],""],
        [["set","1,1","font","mono"],"all widgets"]
      ]) {
        let rejected=false;
        try{executeTool(cmd,q)}catch{rejected=true}
        check(rejected,JSON.stringify(cmd));
      }
      check(JSON.stringify(state)===previous,"rejection changed dashboard");
      apply(result.next);
    });
    await page.reload();
    assert.equal(await page.locator("article[data-background=dark]").count(),4);
    console.log("Tool checks passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
