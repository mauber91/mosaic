const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage({reducedMotion:"no-preference"});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto("http://127.0.0.1:8765/");
    await page.waitForFunction(()=>model.includes("inkling"));
    await page.evaluate(()=>{
      window.resetFixture=()=>{
        state=editDashboard(["dashboard","fitness"],"fitness dashboard");
        state.widgets.push(makeChart("bar","spending","country"));
        render();
      };
      window.resetFixture();
    });
    const tests=[
      [["set",4,"title","Country totals"],[4],"H3"],
      [["set",4,"palette","ocean"],[4],"I"],
      [["set",1,"color","red"],[1],"path"],
      [["set",2,"palette","forest"],[2],"SPAN"],
      [["set",3,"palette","sunset"],[3],"SPAN"],
      [["set",4,"background","dark"],[4],"ARTICLE"],
      [["set","all","background","@4.background"],[1,2,3],"ARTICLE"],
      [["set",1,"background","dark"],[],null],
      [["set",1,"font","serif","size","large"],[1],"H3"],
      [["update",1,"bar"],[1],"I"],
      [["update",1,"line"],[1],"svg"],
      [["update",1,"donut"],[1],"DIV"],
      [["resize",4,12],[4],"ARTICLE"],
      [["move",4,1],[1],"ARTICLE"],
      [["remove",2],[-1],"ARTICLE"],
      [["add","line","spending","month"],[4],"ARTICLE"],
      [["replace",4,"bar","spending","country"],[4],"I"],
      [["dashboard","fitness"],[1,2,3],"ARTICLE"],
      [["dashboard","fitness"],[],null],
    ];
    async function execute(op) {
      return page.evaluate(async op=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const grid=document.getElementById("grid");
        const before=[...grid.children],prev=state;
        const {next}=executeTool(op,op[0]==="dashboard"?"new fitness dashboard":op[0]==="remove"?"remove widget 2":op[0]==="replace"?"replace widget 4":"style all widgets");
        apply(next,undefined,op);
        const current=[...grid.children];
        if (prev.widgets.some((w,i)=>next.widgets.includes(w) && before[i]!==current[next.widgets.indexOf(w)]))
          throw Error("An unchanged card was replaced");
        const active=document.getAnimations().map(a=>{
          const t=a.effect.target;
          const card=t.closest("article");
          return [card?.inert?-1:current.indexOf(card)+1,t.tagName];
        });
        await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));
        return {ids:[...new Set(active.map(a=>a[0]))].sort(),tags:[...new Set(active.map(a=>a[1]))]};
      },op);
    }
    for(const [op,ids,tag] of tests){
      const result=await execute(op);
      console.log(op.join(" "),JSON.stringify(result));
      assert.deepEqual(result.ids,ids);
      if(tag) assert(result.tags.includes(tag));
    }
    await page.waitForFunction(()=>!document.querySelector(".previous-ring,article[inert]"));
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.evaluate(()=>window.resetFixture());
    for(const [op] of tests) assert.deepEqual((await execute(op)).ids,[]);
    assert.deepEqual(errors,[]);
    console.log("All motion checks passed");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
