// Run with playwright-core and a running Mosaic. Uses fresh browser storage.
// --live also exercises the models selected by the local server.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const live=process.argv.includes("--live");
const url=process.env.MOSAIC_TEST_URL || "http://127.0.0.1:8765/";
async function main() {
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const page=await browser.newPage({viewport:{width:390,height:850}});
    const errors=[],queue=[];
    page.on("pageerror",err=>errors.push(err.message));
    if (!live) {
      await page.route(/\/v1\/models$/,route=>route.fulfill({json:
        new URL(route.request().url()).pathname==="/api/v1/models" ? {models:[
          {type:"llm",key:"regular",loaded_instances:[{id:"regular"}]}]} : {data:[{id:"regular"}]}}));
      await page.route("**/v1/chat/completions",route=>{
        const request=route.request().postDataJSON();
        const response=queue.shift();
        if (!response || request.model!=="regular") {
          errors.push("unexpected model call");
          return route.abort();
        }
        const message=request.tools?{tool_calls:[response].flat().map(({action,...args},i)=>({
          id:"id-"+i,type:"function",function:{name:action,arguments:JSON.stringify(args)}
        }))}:{content:JSON.stringify(response)};
        return route.fulfill({json:{choices:[{finish_reason:request.tools?"tool_calls":"stop",message}]}});
      });
    }
    await page.goto(url);
    await page.waitForFunction(()=>!!model);
    await page.click("#catalogButton");
    assert.equal(await page.locator("#datasets summary").count(),6);
    await page.locator("#datasets summary").first().click();
    assert.match(await page.locator("#datasets").innerText(),/Sierra Textiles/);
    await page.keyboard.press("Escape");
    await page.evaluate(async()=>{
      const check=(x,msg)=>{if (!x) throw Error(msg)};
      const reject=(fn,msg)=>{
        try {fn()} catch {return}
        throw Error("Accepted "+msg);
      };
      const query=analytics.queryData;
      const rate={source:"watchlist",group:"supplier",value:"pct(overdue,open_orders)",sort:"desc"};
      const workout={source:"workouts",group:"day,category",value:"sum(workouts)"};
      const results=query(rate);
      check(results.rows[0].value.toFixed(2)==="10.71","percentage");
      check(query({...rate,group:""}).rows[0].value.toFixed(2)==="7.11","weighted rate");
      check(query({...rate,where:{on_time_delivery:"<95"}}).rows.length===2,"numeric filter");
      check(query({...workout,group:"category",where:{day:"Mon,Tue,Wed,Thu,Fri"},sort:"desc",limit:2})
        .rows.map(r=>r.value).join()==="250,175","weekday ranking");
      check(query({...workout,group:"",where:{day:"Sat,Sun"}}).rows[0].value===175,"weekend");
      check(query({...workout,group:"day",where:{category:"Yoga"},sort:"desc",limit:1})
        .rows[0].day==="Sun","filtered workout");
      const names=planningTools().map(t=>t.function.name);
      check(new Set(names).size===names.length && ["getProperties","setProperties","createWidget","queryData"].every(n=>names.includes(n)),"unified tools");
      const partial=readFields(4,["labels","value"])[4];
      check(partial.labels.length===6 && partial.unavailable.includes("value"),"partial fields");
      const months=executeTool(["set",4,"filter","March,April,May,June"],"Filter widget 4").next.widgets[3];
      check(project(months).labels.join()==="Mar,Apr,May,Jun","calendar aliases");
      check(compactCommand({prefill:true,raw:'["get",4,"labels"]]'}).length===3,"extra bracket");
      reject(()=>compactCommand({prefill:true,raw:'["get",4]["remove",1]'}),"trailing command");
      reject(()=>compactCommand({prefill:true,raw:'["get",4'}),"incomplete array");
      for (const q of [{...rate,group:"day"},{...rate,source:"constructor"},{...rate,where:{supplier:"Nobody"}},
        {...rate,where:{constructor:"a"}},{...rate,value:"sum(open_orders);alert(1)"},{...workout,limit:-2},
        {...rate,second:"unknown"},{...rate,where:{overdue:"<0"}},{...rate,values:[443]},{...rate,value:"sum(on_time_delivery)"}])
        reject(()=>query(q),JSON.stringify(q));
      const invalid={...workout,title:"Demo",view:"heatmap"};
      const percent={...rate,title:"Overdue rate",view:"bar",unit:"%",percentage:"on"};
      const computed=analytics.widget(percent);
      check(computed.result.rows[0].value.toFixed(2)==="10.71" && !("percentage" in computed.query),"rate keeps its units");
      reject(()=>analytics.widget({...percent,unit:"orders"}),"inconsistent units");
      reject(()=>analytics.widget({...invalid,percentage:"on"}),"unrequested conversion");
      for (const patch of [{data:{url:"https://example.com"}},{x:"unknown"},{color:"url"},{view:"vega",mark:"image"},{view:"html"}])
        reject(()=>analytics.widget({...invalid,...patch}),"unsafe visualization");
      const before=JSON.stringify(state);
      reject(()=>runDataTool({tool:"createDashboard",widgets:[invalid,{...invalid,source:"unknown"}],title:"Test"},
        "Build a dashboard",()=>{}),"partial dashboard");
      reject(()=>runDataTool({tool:"createWidget",id:1,widgets:[invalid]},"Add a chart",()=>{}),"unrequested replace");
      const batch=widgets=>runDataTool({tool:"createWidget",widgets},"Add charts",()=>{});
      reject(()=>batch([]),"empty batch");
      const pairPrompt="One chart for Strength and another chart for Cardio";
      const combined={...workout,where:{category:"Strength,Cardio"}};
      reject(()=>analytics.verifyRequest(pairPrompt,[combined]),"combined chart");
      reject(()=>analytics.verifyRequest(pairPrompt,[combined,combined]),"duplicate combined filters");
      reject(()=>batch([invalid,{...invalid,source:"unknown"}]),"partial batch");
      reject(()=>batch(Array(widgetLimit+1-state.widgets.length).fill(invalid)),"over capacity");
      reject(()=>runDataTool({tool:"createWidget",id:1,widgets:[invalid,invalid]},"Replace widget 1",()=>{}),"ambiguous replacement");
      reject(()=>analytics.verifyRequest("Plot monthly spend for Mexico",[{source:"monthly_spend",group:"month"}]),"dropped country");
      reject(()=>analytics.verifyRequest("Top workout categories on weekdays",[workout]),"dropped weekdays");
      reject(()=>analytics.verifyRequest("Suppliers below 95% delivery",[rate]),"dropped threshold");
      reject(()=>analytics.verifyRequest("Top 2 suppliers by overdue rate",[rate]),"dropped top N");
      const timeline=runDataTool({tool:"createWidget",widgets:[{title:"Spend",view:"line",source:"monthly_spend",
        value:"sum(spend)",group:"month",sort:"asc"}]},"Chart spending by month",()=>{});
      check(timeline.next.widgets.at(-1).labels.join()==="Jan,Feb,Mar,Apr,May,Jun","calendar order");
      check(before===JSON.stringify(state),"state mutated");
      for (const plan of [
        {...invalid,view:"stacked"}, {...invalid,view:"grouped"}, {...invalid,view:"area"},
        {...rate,title:"Overdue rate",group:"country",view:"heatmap",highlight:"max"},
        {...invalid,view:"histogram",group:"day"},
        {...invalid,view:"vega",mark:"rect",x:"day",y:"category",color:"value"},
        ...["scatter","bubble","layered"].map(view=>({...rate,title:"Comparison",view,
          value:"sum(open_orders)",second:"sum(overdue)"}))
      ]) {
        const w=analytics.widget(plan);
        await renderVega(w);
        check(vegaImages.get(w).includes("role-mark"),"missing "+plan.view);
        if (plan.highlight) check(vegaImages.get(w).includes("10.71%"),"one-row heatmap labels");
      }
    });

    const submit=async(prompt,protocol)=>{
      const prev=await page.evaluate(protocol=>{
        $("protocol").value=protocol;
        return historyRuns[0]?.id || "";
      },protocol);
      await page.fill("#promptBox",prompt);
      await page.press("#promptBox","Enter");
      await page.waitForFunction(id=>!controller && historyRuns[0] && historyRuns[0].id!==id,prev,{timeout:60000});
      const run=await page.evaluate(()=>historyRuns[0]);
      console.log(protocol,prompt,run.status,Math.round(run.total)+" ms",run.error||"");
      return run;
    };
    const heat={title:"Weekly activity",view:"heatmap",source:"workouts",group:"day,category",value:"sum(workouts)"};
    const rate={title:"Overdue rate",view:"bar",source:"watchlist",group:"supplier",value:"pct(overdue,open_orders)",sort:"desc"};
    const missing="Plot monthly spend for Mexico";
    const dashboard="Build a supplier risk dashboard";
    const snapshot=()=>page.evaluate(()=>JSON.stringify(state));
    for (const protocol of ["hybrid","native"]) {
      const before=await snapshot();
      {
        if (!live) {
          const labels={action:"getProperties",targets:4,fields:["labels"]};
          const catalog={action:"describeDataset",source:"monthly_spend"};
          if (protocol==="native") queue.push([labels,catalog],{action:"setProperties",targets:4,properties:{filter:"Mar,Apr,May,Jun"}});
          else queue.push(["get",4,"labels"],["describeDataset",{source:"monthly_spend"}],["set",4,"filter","Mar,Apr,May,Jun"]);
        }
        const filtered=await submit("the monthly spend graph goes from Jan to Jun, can we show only Mar to Jun?",protocol);
        assert.equal(filtered.status,"Applied",filtered.error);
        if (!live) assert.equal(filtered.attempts.length,protocol==="native"?2:3);
        assert.deepEqual(await page.evaluate(()=>project(state.widgets[3]).labels),["Mar","Apr","May","Jun"]);
        assert.deepEqual(await page.evaluate(()=>project(state.widgets[3]).values),[1.53,2.31,2.206,2.48]);
        assert.equal(JSON.parse(await snapshot()).widgets.length,JSON.parse(before).widgets.length);
        await page.click("#undo");
        assert.equal(await snapshot(),before);
      }
      if (!live) queue.push({action:"createWidget",widgets:["Strength","Cardio"].map(category=>({
        ...heat,title:category,view:"line",group:"day",where:{category}
      }))});
      const pair=await submit("i want to see one chart for strength workouts per day and another chart for cardio workouts per day",protocol);
      if (pair.status!=="Applied") console.log(pair.attempts.map(a=>[a.raw,a.calls,a.issue]));
      assert.equal(pair.status,"Applied",pair.error);
      const after=JSON.parse(await snapshot());
      assert.deepEqual(after.widgets.slice(0,-2),JSON.parse(before).widgets);
      assert.deepEqual(after.widgets.slice(-2).map(w=>w.result.rows.map(r=>r.value)).sort(),
        [[34,28,39,33,41,27,24],[42,51,48,56,53,39,31]]);
      await page.click("#undo");
      assert.equal(await snapshot(),before);
      if (!live) {
        const read={action:"describeDataset",source:"workouts"};
        queue.push(protocol==="native"?[read,{action:"sampleData",source:"workouts"}]:read,
          {action:"createWidget",widget:heat});
      }
      const run=await submit("Create a heatmap of workouts by day and category",protocol);
      assert.equal(run.status,"Applied",run.error);
      if (!live && protocol==="hybrid") assert.match(run.fallback,/No loaded decision/);
      for (const stage of ["Route request","Select tool","Execute query","Render Vega-Lite","Build dashboard DOM"])
        assert.ok(run.steps.some(s=>s.name===stage && s.time>=0),stage);
      const cells=page.locator(".vega-plot .role-mark path");
      assert.equal(await cells.count(),21);
      await cells.first().click();
      assert.match(await page.locator(".vega-plot output").innerText(),/42/);
      await page.click("#undo");
      assert.equal(await snapshot(),before);
      if (!live) queue.push({action:"queryData",query:{source:"watchlist",value:"sum(overdue)"}},
        {action:"createDashboard",title:"Risk",widgets:[{...rate,title:"Overdue orders",view:"kpi",group:"",value:"sum(overdue)"},rate]});
      const summary=await submit(dashboard,protocol);
      if (summary.status!=="Applied") console.log(summary.attempts.map(a=>[a.raw?.slice(0,350),a.issue]));
      assert.equal(summary.status,"Applied",summary.error);
      const built=await page.evaluate(()=>state);
      assert.ok(built.widgets.length>1 && built.widgets.every(w=>w.query));
      assert.ok(built.widgets.some(w=>w.query.source==="watchlist"));
      await page.click("#undo");
      assert.equal(await snapshot(),before);
      if (!live) queue.push({action:"createWidget",widget:{title:"Spend",view:"line",source:"monthly_spend",group:"month",value:"sum(spend)"}},
        {action:"clarify",reason:"Monthly spend by country isn't recorded."});
      const issue=await submit(missing,protocol);
      assert.equal(issue.status,"Needs clarification");
      assert.match(issue.error,/month|country|Mexico/i);
      assert.equal(await snapshot(),before);
    }
    if (!live) queue.push({action:"createWidget",widget:rate});
    const ranking=await submit("Rank suppliers by overdue rate","compact");
    assert.equal(ranking.status,"Applied",ranking.error);
    assert.match(await page.locator("#grid").innerText(),/10\.71%/);
    if (!live) queue.push({action:"createWidget",widget:heat});
    const add=await submit("Add a heatmap of workouts by day and category","compact");
    assert.equal(add.status,"Applied",add.error);
    await page.reload();
    await page.waitForSelector(".vega-plot .role-mark path");
    assert.equal(await page.locator(".vega-plot .role-mark path").count(),21);
    assert.match(await page.locator("#grid").innerText(),/10\.71%/);
    await page.locator("article").last().locator(".tool").click();
    assert.match(await page.locator("#queryInfo").textContent(),/workouts/);
    await page.getByRole("button",{name:"Apply changes"}).click();
    await page.waitForSelector(".vega-plot .role-mark path");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    assert.deepEqual(errors,[]);
    assert.equal(queue.length,0);
    console.log("Catalog, queries, validation, data tools, Vega-Lite, storage and Undo passed.");
  } finally {await browser.close()}
}
main().catch(e=>{console.error(e); process.exitCode=1});
