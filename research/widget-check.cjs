// Fresh browser storage. Add --live to test the selected local model as well.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on("pageerror",err=>errors.push(err.message));
    await page.goto("http://127.0.0.1:8765/");
    await page.evaluate(()=>{
      window.fixture=()=>{
        state=editDashboard(["dashboard","fitness"],"fitness dashboard");
        state.widgets.unshift(makeChart("bar","spending","country"));
        state.widgets[2].title="Workouts by category (units)";
        render();
      };
      const check=(ok,label)=>{if (!ok) throw Error(label)};
      const reject=(fn,label)=>{
        try {fn()} catch {return}
        throw Error("Accepted invalid "+label);
      };
      const set=(id,...pairs)=>{
        const cmd=["set",id,...pairs];
        apply(executeTool(cmd,"edit widgets").next,undefined,cmd);
      };
      set(1,"width","12","precision",3);
      check(state.widgets[0].width===12 && document.querySelector(".value").textContent==="$2.480M","numeric strings");
      set(1,"source","orders/count","unit","auto","precision","auto");
      check(document.querySelector(".value").textContent==="1,284 orders","KPI dataset");
      set(6,"filter","Atlas Home","unit","auto");
      check(document.querySelector("table").innerText.includes("65 orders"),"table units");
      fixture();
      const donut=()=>document.querySelectorAll("article")[2];
      const read=readFields(3,["schema","data","sourceUnit"])[3];
      check(Object.keys(read.schema).length===5 && read.sourceUnit==="workouts" && read.data.values[0]===320,"discovery");
      const snapshot=JSON.stringify(state), first=$("grid").firstChild;
      reject(()=>set("all","unit","workouts"),"mixed units");
      reject(()=>set(3,"filter","Missing"),"filter");
      reject(()=>set(3,"source","unknown"),"dataset");
      reject(()=>set(3,"precision",15),"precision");
      reject(()=>executeTool(["compose","all"],"design widgets"),"composition target");
      check(snapshot===JSON.stringify(state),"partial update");
      set(3,"unit","auto","animation","off","border","dashed","shadow","soft","spacing","roomy","height","tall");
      check(donut().innerText.includes("320 workouts") && donut().innerText.includes("700 workouts"),"units");
      check(donut().dataset.border==="dashed" && donut().dataset.spacing==="roomy" && !donut().getAnimations({subtree:true}).length,"presentation");
      check(first===$("grid").firstChild,"unrelated card");
      set(3,"filter","Strength,Yoga","percentage","on","sort","asc","precision",1);
      check(donut().querySelector(".push").textContent==="32.5%" && !donut().innerText.includes("Cardio"),"shares after filter");
      check(state.widgets[2].values.join()==="320,226,154","mutated raw values");
      $("undo").click();
      set(3,"aggregation","average","precision","1");
      check(donut().innerText.includes("45.7 workouts"),"average");
      $("undo").click();
      set(1,"currency","USD","precision",2,"sort","asc");
      check($("grid").firstChild.innerText.includes("$660.00K"),"currency");
      set(2,"metric","spending","grouping","country","tooltips","off");
      check(!document.querySelector("circle title") && sourceOf(state.widgets[1])==="spending/country","source and tooltips");
      const plan={sections:["total","tiles"],fields:["label","value","share"],columns:3};
      const w=state.widgets[2];
      for(const bad of [{...plan,html:"<script>"},{...plan,columns:9},{...plan,fields:["value","label","script"]},
          {...plan,sections:[]},{...plan,sections:["rows","tiles"]}])
        reject(()=>validatePlan(w,bad),"plan");
      const cmd=nativeCommand({function:{name:"composeWidget",arguments:'{"id":3}'}});
      check(executeTool(cmd,"custom widget 3").compose===3,"native compose");
      const widgets=state.widgets.slice();
      widgets[2]={...w,composition:validatePlan(w,plan)};
      apply({...state,widgets},undefined,cmd);
      check(donut().querySelectorAll(".tile").length===3 && donut().innerText.includes("45.7%"),"tiles");
      set(3,"filter","!Yoga");
      check(donut().innerText.includes("546 workouts") && donut().querySelectorAll(".tile").length===2,"live data");
    });
    await page.reload();
    assert.equal(await page.locator(".tile").count(),2);
    await page.getByRole("button",{name:"Edit widget 3"}).click();
    assert.equal(await page.locator("#options summary").count(),5);
    await page.getByText("Restore standard chart",{exact:true}).click();
    assert.equal(await page.locator(".ring").count(),1);
    await page.getByRole("button",{name:"Edit widget 3"}).click();
    await page.locator("#options summary").filter({hasText:"Formatting"}).click();
    await page.selectOption('#options select[name="precision"]',"2");
    await page.getByRole("button",{name:"Apply changes"}).click();
    assert.match(await page.locator(".legend").innerText(),/320\.00 workouts/);
    console.log("Widget settings, layout validation, rendering, persistence and Undo passed");
    if (process.argv.includes("--live")) {
      await page.waitForFunction(()=>model.includes("inkling"));
      for (const protocol of ["compact","native"]) {
        await page.evaluate(protocol=>{
          state=editDashboard(["dashboard","fitness"],"fitness dashboard");
          state.widgets.unshift(makeChart("bar","spending","country"));
          render();
          $("protocol").value=protocol;
        },protocol);
        for (const q of ["Add units to the workouts by category widget",
          "Show widget 3 as a total above tiles with labels, values and shares",
          "Restore the standard chart on widget 3"]) {
          await page.fill("#promptBox",q);
          await page.press("#promptBox","Enter");
          await page.waitForFunction(q=>!controller && historyRuns[0]?.prompt===q,q);
          const result=await page.evaluate(()=>{
            const run=historyRuns[0], card=$("grid").children[2];
            return {status:run.status,ms:Math.round(run.total),calls:run.attempts.length,
              title:card.querySelector("h3").textContent,body:card.innerText,tiles:card.querySelectorAll(".tile").length,
              commands:run.attempts.map(a=>a.parsed),error:run.error};
          });
          console.log(protocol,q,result.ms,result.calls,JSON.stringify(result.commands));
          assert.equal(result.status,"Applied",result.error);
          assert.equal(result.title,"Workouts by category");
          assert.match(result.body,/320 workouts/);
          assert.match(result.body,/700 workouts/);
          assert.equal(result.tiles,q.includes("tiles")?3:0);
          if (result.tiles) assert.match(result.body,/45\.7%/);
        }
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
