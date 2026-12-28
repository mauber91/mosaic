const {chromium}=require("playwright-core");
const structured=[
  ["Make the monthly spend chart dark, use the ocean palette and show only March through June",(w,l)=>w.length===6 && w[3].style?.background==="dark" && w[3].style?.palette==="ocean" && l.join()==="Mar,Apr,May,Jun" && w.every((x,i)=>i===3 || !x.style?.palette && !x.style?.background)],
  ["Apply the forest palette to the entire dashboard",w=>w.every(x=>x.style?.palette==="forest")],
  ["Use a serif font and a large title on widget 4",w=>w[3].style?.font==="serif" && w[3].style?.size==="large"],
  ["Make widget 4 full width and give it a dark background",w=>w[3].width===12 && w[3].style?.background==="dark"],
];
const cases=[
  ["Give all widgets a dark background",w=>w.every(x=>x.style?.background==="dark")],
  ["the monthly spend graph goes from Jan to Jun, can we show only Mar to Jun?",(w,l)=>w.length===6 && l.join()==="Mar,Apr,May,Jun"],
  ["On widget 4 keep March through June",(w,l)=>w.length===6 && l.join()==="Mar,Apr,May,Jun"],
  ["Use the ocean palette and rename widget 4 to Spending overview",w=>w[3].style?.palette==="ocean" && w[3].title==="Spending overview"],
  ["Add a muted yellow as a background to all the widgets",w=>w.every(x=>/^#[a-f0-9]{6}$/i.test(x.style?.background) && x.style.background===w[0].style.background)],
  ["Turn the trend into bars",w=>w[3].type==="bar" && w.length===6],
  ["Rank suppliers by overdue rate",w=>w[6]?.result?.rows[0]?.value.toFixed(2)==="10.71" && w[6].result.rows.length===3],
  ["Create a heatmap of workouts by day and category",w=>w[6]?.result?.rows.length===21 && w[6].type==="vega"],
  ["i want to see one chart for strength workouts per day and another chart for cardio workouts per day",w=>w.length===8 && w.slice(6).map(x=>x.result.rows.reduce((s,r)=>s+r.value,0)).sort().join()==="226,320"],
  ["Plot monthly spend for Mexico",(w,l,r)=>r.status==="Needs clarification" && w.length===6],
  ["Build a new fitness dashboard",w=>w.length===3 && w[0].title.includes("workouts")],
  ["Show widget 4 as a total above tiles with labels, values and shares",w=>!!w[3].composition]
];
(async()=>{
 const browser=await chromium.launch({channel:"chrome"});
 try {
  const page=await browser.newPage();
  await page.goto(process.env.MOSAIC_TEST_URL || "http://127.0.0.1:8765/");
  await page.waitForFunction(()=>!!model);
  if (process.argv.includes("--compare")) {
    const ids=await page.evaluate(()=>({chat:model,decision:decisionModel}));
    console.log("Loaded models",ids);
    if(!ids.decision) throw Error("Load the Julia decision model before comparing all four modes.");
  }
  for(const protocol of process.argv.slice(2).length?process.argv.slice(2).filter(arg=>arg!=="--compare"):["hybrid","native"]){
   let passed=0,total=0,fallbacks=0,deferrals=0;
   const suite=process.argv.includes("--compare") ? [...cases.slice(0,3),cases[5],...structured] : cases;
   for(const [q,check] of suite){
    const id=await page.evaluate(p=>{$("reset").click();$("protocol").value=p;return historyRuns[0]?.id||""},protocol);
    await page.fill("#promptBox",q);
    await page.press("#promptBox","Enter");
    await page.waitForFunction(id=>!controller && historyRuns[0] && historyRuns[0].id!==id,id,{timeout:60000});
    const [w,l,r]=await page.evaluate(()=>[state.widgets,state.widgets[3] && project(state.widgets[3]).labels,historyRuns[0]]);
    let ok=false;
    try{ok=(r.status==="Applied" || r.status==="Needs clarification") && check(w,l,r)}catch{}
    if(ok)passed++;
    if(r.fallback) console.log("Routing",r.fallback);
    if(r.fallback && protocol==="mobius-only")deferrals++;
    else if(r.fallback)fallbacks++;
    total+=r.total;
    const tools=r.attempts.map(a=>a.mode==="MOBIUS decisions"?"MOBIUS":a.mode==="Decision model"?"decision":a.calls?.map(c=>c.function.name).join("+")||a.parsed?.[0]||a.parsed?.tool||a.mode);
    for(const a of r.attempts) if(a.issue) console.log("Diagnostic",a.issue,a.raw?.slice(0,180));
    console.log(protocol,ok?"PASS":"FAIL",Math.round(r.total),r.attempts.length,q.slice(0,30),tools.join(">"),ok?"":JSON.stringify([r.error,r.attempts.map(a=>a.parsed||a.raw)]).slice(0,550));
   }
   console.log(protocol,passed,"/",suite.length,Math.round(total),"ms",fallbacks,"fallbacks",deferrals,"deferrals");
   if(passed!==suite.length)process.exitCode=1;
  }
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
