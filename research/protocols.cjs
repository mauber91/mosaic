// Run against an already running Mosaic instance. Only synthetic state in a fresh context.
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const {isDeepStrictEqual: equal} = require("node:util");
const prompts = [
  'i want all widgets to have the same background color as the "spend by country" one',
  'Give widgets 1 and 3 the same background as widget 4',
  'Make the background dark on every widget',
  'Use the forest palette and rename widget 4 to Regional spend',
  'Make widget 1 full width',
  'Turn the trend into bars',
  'Remove widget 2',
  'Add a bar chart of spending by month',
  'Give widgets 1 and 2 a serif font',
  'Read all backgrounds, then set the font to mono only on widgets with dark backgrounds',
  'Read widget 4 values. If the first value exceeds 900, set its font to serif. Otherwise set it to mono.',
  'Remove widget 99'
];
const variants=[
  "Copy the background of Spend by country to the rest of the dashboard",
  "Match the backgrounds of widgets 1 and 3 to widget 4",
  "Give all my widgets a dark background",
  "Call the country chart Regional spend and switch its palette to forest",
  "Let Daily workouts span all twelve columns",
  "Show Daily workouts as a bar chart instead of a line",
  "Delete widget 2 from my dashboard",
  "Add monthly spending as bars",
  "Use serif for both widgets 1 and 2",
  "Check every widget's background. Only those with a dark background should use a mono font.",
  "Look up the first value in Spend by country. Choose serif for its font if that value is above 900, mono otherwise.",
  "Delete widget 99 from my dashboard"
];
function expected(before,i) {
  const result=structuredClone(before), w=result.widgets;
  const style=(ids,props)=>ids.forEach(n=>w[n-1].style={...w[n-1].style,...props});
  switch(i){
    case 0: style([1,2,3],{background:w[3].style.background});break;
    case 2: style([1,2,3,4],{background:"dark"});break;
    case 1: style([1,3],{background:w[3].style.background});break;
    case 3: style([4],{palette:"forest"});w[3].title="Regional spend";break;
    case 4: w[0].width=12;break;
    case 5: w[0].type="bar";break;
    case 6: w.splice(1,1);break;
    case 7: w.push({type:"bar",width:6,title:"Monthly spend ($M)",labels:["Jan","Feb","Mar","Apr","May","Jun"],values:[1.24,1.86,1.53,2.31,2.206,2.48]});break;
    case 8: style([1,2],{font:"serif"});break;
    case 9: style(w[3].style.background==="dark"?[4]:[2],{font:"mono"});break;
    case 10: style([4],{font:w[3].values[0]>900?"serif":"mono"});break;
    case 11: break;
  }
  return result;
}
async function main(){
  const browser=await chromium.launch({channel:"chrome",headless:true});
  try{
    const page=await browser.newPage();
    page.on("pageerror",e=>console.error(e));
    await page.goto("http://127.0.0.1:8765/");
    await page.waitForFunction(()=>model.includes("inkling") && canPrefill);
    const rows=[];
    const fixture=await page.evaluate(()=>{
      const fixture=editDashboard(["dashboard","fitness"],"fitness dashboard");
      fixture.widgets.push({...makeChart("bar","spending","country"),style:{background:"dark",palette:"ocean"}});
      return fixture;
    });
    const rounds=Number(process.argv[3]||1);
    for(let r=0;r<rounds;r++) for(let j=0;j<prompts.length;j++){
      const i=(j+5*r)%prompts.length;
      const before=structuredClone(fixture);
      if(r%2){
        before.widgets[3].style.background="light";
        before.widgets[1].style={background:"dark"};
        before.widgets[3].values[0]=730;
      }
      for(const protocol of (i+r)%2?["native","compact"]:["compact","native"]){
        const q=(process.argv.includes("--variants")?variants:prompts)[i];
        await page.evaluate(({before,protocol,q})=>{
          state=before;historyStack=[];render();
          $("protocol").value=protocol;$("protocol").onchange();
          $("promptBox").value=q;$("ask").requestSubmit();
        },{before,protocol,q});
        await page.waitForFunction(()=>!controller,null,{timeout:180000});
        const {after,run,restored}=await page.evaluate(()=>{
          const after=state,run=historyRuns[0];
          if(historyStack.length) $("undo").click();
          return {after,run,restored:state};
        });
        const reads=run.attempts.filter(a=>a.result);
        const correct=equal(after,expected(before,i)) && equal(restored,before) &&
          (i===11 ? run.status==="Failed" && run.attempts.some(a=>["clarify","remove"].includes(a.parsed?.[0]))
            : run.status==="Applied") &&
          (i!==9 && i!==10 || reads.some(a=>a.result[4]?.[i===9?"background":"values"]!==undefined));
        const row={i,q,r,protocol,correct,ms:Math.round(run.total),status:run.status,error:run.error,
          model:run.model,calls:run.attempts.map(a=>({op:a.parsed,read:a.result,usage:a.usage,elapsed:Math.round(a.elapsed),finish:a.finish,issue:a.issue})),
          after:correct?undefined:after};
        rows.push(row);
        console.log(i,protocol,correct,row.ms,JSON.stringify(row.calls.map(c=>c.op)),row.error||"");
      }
    }
    if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify({fixture,rows},null,2),{flag:"wx"});
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
