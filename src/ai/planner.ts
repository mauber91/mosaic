const widgetLimit = 48;
const gridWidths = Array.from({ length: 12 }, (_, i) => i + 1);
const turnLimit = 8;

// Both protocols expose the same actions on every turn. Only Julia's
// optional fast path selects candidates before the chat model runs.
function widgetInventory() {
  return state.widgets
    .map((w, i) => i + 1 + " " + w.title + " (" + w.type + ")")
    .join(", ");
}

function planningPrompt(native: boolean): string {
  const inventory = widgetInventory();
  const settings = Object.entries(optionsCatalog)
    .map(([key, v]) => key + "=" + (Array.isArray(v) ? v.join("|") : v))
    .join(", ");
  const catalog = analytics
    .listDatasets()
    .map(
      (s) =>
        s.id +
        " (" +
        s.description +
        "): dimensions " +
        (s.dimensions.join(",") || "none") +
        "; measures " +
        Object.entries(s.measures)
          .map(([k, v]) => k + " [" + v + "]")
          .join(", "),
    )
    .join("\n");
  const syntax = native
    ? "Call one function per turn."
    : "Return one JSON array only. No prose. Commands:\n" +
      '["list"], ["get",target,"field",...], ["set",target,"key",value,...], ["remove",target], ["move",id,position], ["update",id,"bar"], ["compose",id], ["component",id,"search","minimum"], ["dashboard","fitness" or "sourcing"], ["clarify","reason"].\n' +
      '["add","type","metric","by"], ["replace",id,"type","metric","by"] for simple charts.\n' +
      '["listDatasets"], ["describeDataset",{"source":"workouts"}], ["sampleData",{"source":"workouts"}], ["queryData",{"query":{...}}], ["createWidget",{"widgets":[...]}], ["createDashboard",{"title":"...","widgets":[...]}].';
  return [
    syntax,
    "You edit a dashboard. Use existing IDs. Act directly when possible. Read missing information on demand. Never invent data or IDs. Defaults are suggestions. Honor explicit preferences. For dashboard-wide styling use all. Clarify only missing data or genuinely ambiguous intent.",
    "Current widgets: " + inventory,
    'Targets: ID, "all", "charts", or comma-separated IDs. Read fields include title,type,labels,values,data,schema,style and settings. Copy with "@4.background" using actual source ID.',
    "Modify existing charts in place. Set all requested properties together. For a range, read labels if needed and set filter to an inclusive comma-separated list of existing labels. Prefix ! to exclude. Use all to clear.",
    "Properties: title, width (1–12 columns), background default/dark/light or choose #RRGGBB for any shade, color #RRGGBB for accent, palette ocean/forest/sunset/default/next (next for unspecified change), custom palette as comma-separated hex colors, radius/padding in pixels, font serif/mono/default, size large/small/default, " +
      settings,
    "Show units on values with unit=auto. Restore standard chart with view=standard. For a custom arrangement like total above tiles, use " +
      (native ? "composeWidget" : "compose") +
      " on an existing bar, line or donut.",
    "For interactive controls or designs beyond compose, use " +
      (native ? "designComponent" : "component") +
      " on one existing bar, line or donut. A widget ID fully identifies its data. For an interactive explorer call this tool directly with the requested controls from search,minimum,sort,select. Example: " +
      (native
        ? 'designComponent with id and controls ["search","minimum"]'
        : '["component",4,"search","minimum"]') +
      ". Search filters the chart labels and minimum slider filters its numeric values by default. Never ask for these defaults.",
    "Change chart type via " +
      (native ? "updateChart" : "update") +
      " (trend means line). Simple charts: bar/line/donut/grouped. Metrics: spending by month/category/country, workouts by day/category, overdue by supplier.",
    "Open a fitness or sourcing dashboard via dashboard. For other requested new dashboards use createDashboard with typically 3-5 distinct widgets. Only replace with id when explicitly requested." +
      (native
        ? ""
        : " A request to build a dashboard about a topic is sufficient. Choose meaningful KPIs and charts from the available measures yourself. Return one createDashboard command directly."),
    "For new data charts and calculations use createWidget with one widgets array, one entry per chart with its own filters. Use the catalog directly. Queries execute automatically. Never supply literal data or code.",
    "Independent datasets, no joins. Monthly spend has no country. Watchlist has no dates. Clarify missing data.\n" +
      catalog,
    "Each widget requires title, view (" +
      analytics.views.join("|") +
      "), source, value. Query fields directly on widget: value=sum(field), avg(field), min(field), max(field), count(), pct(a,b), ratio(a,b), difference(a,b). Overdue rate=pct(overdue,open_orders). Optional second measure, group=comma-separated dimensions (omit for KPI), where={field:comma-separated labels or numeric comparison}, sort asc/desc, limit integer.",
    'Examples: where={"day":"Sat,Sun","category":"Yoga"} or {"on_time_delivery":"<95"}. Omit sort for time series. Heatmap, grouped and stacked use two groups. Scatter and layered require second. Histogram groups by observation. Suggested widths 4/6/8/12, palette, background, highlight max/min. Vega mark ' +
      analytics.marks.join("|") +
      " and x,y,optional color,size,shape,opacity,detail,xOffset,yOffset bind to group fields or value,second. Lines and areas can interpolate linear/step/monotone/basis.",
    native
      ? 'Use the provided functions. For multiple style changes call setProperties once, e.g. {"targets":2,"properties":{"palette":"forest","title":"Expenses"}}.'
      : 'Examples: ["set",2,"palette","ocean","title","Expenses"] or ["createWidget",{"widgets":[{"title":"Open orders by country","view":"bar","source":"watchlist","group":"country","value":"sum(open_orders)","sort":"desc"}]}]. Return a single array.',
  ].join("\n");
}

function planningTools() {
  const field = { type: "string" },
    integer = { type: "integer" };
  const queryFields = {
    source: field,
    value: field,
    second: field,
    group: field,
    where: { type: "object", additionalProperties: field },
    sort: field,
    limit: integer,
  };
  const record = (properties, required) => ({
    type: "object",
    properties,
    required,
    additionalProperties: false,
  });
  const widget = record(
    {
      ...queryFields,
      title: field,
      view: { type: "string", enum: analytics.views },
      width: integer,
      shape: field,
      opacity: field,
      detail: field,
      xOffset: field,
      yOffset: field,
      interpolate: field,
      mark: field,
      x: field,
      y: field,
      color: field,
      size: field,
      highlight: field,
      palette: field,
      background: field,
    },
    ["title", "view", "source", "value"],
  );
  return [
    ...nativeTools,
    tool("listDatasets", "List available datasets", {}),
    tool("describeDataset", "Read fields and valid labels", { source: field }),
    tool("sampleData", "Read up to five original rows", { source: field }),
    tool("queryData", "Preview aggregate rows before creating a widget", {
      query: record(queryFields, ["source", "value"]),
    }),
    tool(
      "createWidget",
      "Add one or more widgets together. Only use id for a single explicit replacement.",
      {
        widgets: {
          type: "array",
          items: widget,
          minItems: 1,
          maxItems: widgetLimit,
        },
        id: integer,
      },
      ["widgets"],
    ),
    tool("createDashboard", "Create a whole dashboard", {
      title: field,
      widgets: { type: "array", items: widget },
    }),
    tool("clarify", "Explain missing data or unclear intent", {
      reason: field,
    }),
  ];
}

function planningRequest(run, history, a, opening = "[") {
  if (a.prefill) {
    const turn = (role, text) =>
      "<|message_" +
      role +
      "|><|content_text|>" +
      text.replaceAll("<|", "< |") +
      "<|end_message|>";
    return {
      model: run.model,
      temperature: 0,
      stream: true,
      stream_options: { include_usage: true },
      stop: ["<|end_message|>"],
      max_tokens: 1200,
      prompt:
        turn("system", run.system) +
        turn("system", "Thinking effort level: 0") +
        turn("user", run.prompt) +
        history
          .map((m) =>
            turn(m.role === "assistant" ? "model" : "user", m.content),
          )
          .join("") +
        "<|message_model|><|content_text|>" +
        opening,
    };
  }
  return {
    model: run.model,
    temperature: 0,
    stream: !run.legacy,
    reasoning_effort: "none",
    max_tokens: 1200,
    stream_options: run.legacy ? undefined : { include_usage: true },
    messages: [
      { role: "system", content: a.retryPrompt || run.system },
      { role: "user", content: run.prompt },
      ...history,
    ],
    ...(run.native
      ? {
          tools: planningTools().filter(
            (t) => !a.finalTurn || !nativeReads.has(t.function.name),
          ),
          tool_choice: "required",
        }
      : {}),
  };
}

// A read or layout proposal needs a follow-up, which the final turn cannot make.
const nativeReads = new Set([
  "getWidgets",
  "getProperties",
  "listDatasets",
  "describeDataset",
  "sampleData",
  "queryData",
  "composeWidget",
  "designComponent",
]);
const readTools = new Set([
  "list",
  "get",
  "listDatasets",
  "describeDataset",
  "sampleData",
  "queryData",
]);

function compactCommand(a) {
  const text = a.raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, "");
  try {
    return JSON.parse(text);
  } catch (error) {
    // Inkling occasionally repeats the outer closing bracket after prefill.
    // Accept only a complete single command with exactly one extra bracket.
    if (!a.prefill || !text.endsWith("]]")) throw error;
    const op = JSON.parse(text.slice(0, -1));
    if (!Array.isArray(op) || typeof op[0] !== "string") throw error;
    a.issue = "Ignored one redundant closing bracket.";
    return op;
  }
}

function parsePlanningCall(a) {
  if (!["stop", "tool_calls"].includes(a.finish))
    throw Error("The tool response was incomplete.");
  let args;
  if (a.native) {
    if (a.calls?.length !== 1) throw Error("Choose one tool.");
    const call = a.calls[0],
      fn = call.function;
    if (nativeTools.some((t) => t.function.name === fn.name))
      return nativeCommand(call);
    args = { ...JSON.parse(fn.arguments), tool: fn.name };
  } else {
    const op = compactCommand(a);
    if (Array.isArray(op)) {
      const [name, params] = op;
      if (name === "clarify" && op.length <= 2)
        return {
          tool: name,
          reason:
            typeof params === "string"
              ? params
              : "Please clarify the requested change.",
        };
      if (
        ![
          "listDatasets",
          "describeDataset",
          "sampleData",
          "queryData",
          "createWidget",
          "createDashboard",
        ].includes(name)
      )
        return op;
      if (
        op.length > 2 ||
        (params !== undefined &&
          (!params || typeof params !== "object" || Array.isArray(params)))
      )
        throw Error("Use one arguments object after the tool name.");
      args = { ...params, tool: name };
    } else {
      // Older compact data actions are still accepted.
      const { action, ...rest } = op;
      args = { ...rest, tool: action };
    }
  }
  // Accept older single-widget responses without advertising two schemas.
  if (
    args.tool === "createWidget" &&
    Object.hasOwn(args, "widget") &&
    !Object.hasOwn(args, "widgets")
  ) {
    args.widgets = [args.widget];
    delete args.widget;
  }
  const definition = planningTools().find((t) => t.function.name === args?.tool)
    ?.function.parameters;
  if (
    nativeTools.some((t) => t.function.name === args.tool) ||
    !definition ||
    definition.required.some((k) => !Object.hasOwn(args, k)) ||
    Object.keys(args).some(
      (k) => k !== "tool" && !Object.hasOwn(definition.properties, k),
    )
  )
    throw Error(
      "Choose a data tool with its documented fields. Use a widgets array for createWidget and createDashboard.",
    );
  return args;
}

function runDataTool(call, q, phase, warn) {
  const { tool: name, source, id } = call;
  switch (name) {
    case "listDatasets":
      return { result: analytics.listDatasets() };
    case "describeDataset":
      return { result: analytics.describeDataset(source) };
    case "sampleData":
      return { result: analytics.sampleData(source) };
    case "queryData":
      phase("Execute query");
      return { result: analytics.queryData(call.query) };
    case "clarify":
      throw new Clarification(
        typeof call.reason === "string" && call.reason.trim()
          ? call.reason
          : "Which data should this show?",
      );
  }
  const full = name === "createDashboard";
  if (!full && name !== "createWidget") throw Error("Unknown data tool.");
  if (
    full &&
    (!/\bdashboard\b/i.test(q) ||
      /\b(?:to|on|into) (?:my |the |this )?dashboard\b/i.test(q) ||
      typeof call.title !== "string" ||
      !call.title.trim() ||
      call.title.length > 160 ||
      call.title.includes("<|"))
  )
    throw Error("Only create a new dashboard when explicitly requested.");
  const replace = /\b(replace|swap|instead)\b/i.test(q);
  const requested = q.match(/\b(?:widget|chart)\s*#?\s*(\d+)/i);
  if (
    (id !== undefined &&
      (!Number.isInteger(id) ||
        id < 1 ||
        !state.widgets[id - 1] ||
        !replace ||
        (requested && id !== +requested[1]))) ||
    (replace && id === undefined)
  )
    throw Error("Identify the existing widget to replace.");
  const requestedPlans = call.widgets;
  if (
    !Array.isArray(requestedPlans) ||
    !requestedPlans.length ||
    requestedPlans.length > widgetLimit
  )
    throw Error("Provide a widgets array with 1–" + widgetLimit + " entries.");
  if (id && requestedPlans.length !== 1)
    throw Error("Replace one widget at a time.");
  if (
    !full &&
    !id &&
    state.widgets.length + requestedPlans.length > widgetLimit
  )
    throw Error(
      "This dashboard has room for " +
        (widgetLimit - state.widgets.length) +
        " more widgets.",
    );
  // The source rows are in calendar order. Numeric sorting would scramble a
  // time series when the model adds a default sort without a ranking request.
  const plans = requestedPlans.map((p) => {
    if (
      p?.sort &&
      !p.limit &&
      /\b(day|month)\b/.test(p.group) &&
      !/\b(sort\w*|order by|rank\w*|highest|lowest|ascending|descending|most|least|top|bottom)\b/i.test(
        q,
      )
    ) {
      const { sort, ...chronological } = p;
      return chronological;
    }
    return p;
  });
  phase(
    "Execute " + (plans.length === 1 ? "query" : plans.length + " queries"),
  );
  const widgets = plans.map((p) => analytics.widget(p));
  phase("Check requested filters");
  analytics.verifyRequest(q, plans, warn);
  const next = full
    ? { title: call.title.trim(), widgets }
    : { ...state, widgets: state.widgets.slice() };
  if (!full) {
    if (id) next.widgets[id - 1] = widgets[0];
    else next.widgets.push(...widgets);
  }
  return {
    next,
    resolved: plans,
    result: widgets.map((w) => ({
      source: w.query.source,
      rows: w.result.rows,
    })),
    command: full ? ["dashboard", "custom"] : id ? ["replace", id] : ["add"],
  };
}

class Clarification extends Error {}

function toolName(call) {
  return Array.isArray(call) ? call[0] : call.tool;
}

async function planEdit(
  run: DashboardRun,
  signal: AbortSignal,
  phase: Phase,
  checkCurrent: () => void,
  nextAttempt: () => void,
) {
  const history = [],
    seen = new Set(),
    reads = [];
  run.system = planningPrompt(run.native);
  if (run.system.includes("<|"))
    throw Error("Unsupported model control token.");
  run.route = "Unified tools · " + run.model;
  const prefill = !run.native && usePrefill(run.model);
  const warn = (message) => (run.warnings ??= []).push(message);
  const execute = (call) => {
    phase("Tool · " + toolName(call));
    const edit = Array.isArray(call)
      ? executeTool(call, run.prompt, reads, warn)
      : runDataTool(call, run.prompt, phase, warn);
    if (toolName(call) === "get") reads.push(edit.result);
    return edit;
  };
  let repairs = 0;
  for (let turn = 0; turn < turnLimit; turn++) {
    const a: Attempt = {
      mode: run.native
        ? "Native functions"
        : prefill
          ? "Inkling compact"
          : "Compact chat",
      unified: true,
      raw: "",
      native: run.native,
      prefill,
    };
    a.finalTurn = turn === turnLimit - 1;
    if (run.native && a.finalTurn)
      a.retryPrompt =
        run.system +
        "\nFinal turn. Use the information already retrieved. Complete the edit now or clarify. For a requested dashboard choose suitable metrics yourself and call createDashboard.";
    if (run.native && run.attempts.at(-1)?.finish === "length")
      a.retryPrompt =
        "Use one concise function call. Read missing fields only if necessary. Current widgets: " +
        widgetInventory();
    run.attempts.push(a);
    $("latest").textContent = history.length
      ? "Preparing follow-up…"
      : "Choosing tools…";
    await completion(
      JSON.stringify(planningRequest(run, history, a)),
      signal,
      a,
      phase,
    );
    phase("Select tool");
    checkCurrent();
    if (prefill) a.raw = "[" + a.raw;
    let results, edit;
    try {
      const multi = run.native && a.calls?.length > 1;
      const calls = multi
        ? Array.from(a.calls, (call) =>
            parsePlanningCall({ ...a, calls: [call] }),
          )
        : [parsePlanningCall(a)];
      a.parsed = multi ? calls : calls[0];
      if (
        multi &&
        (calls.length > 6 || calls.some((c) => !readTools.has(toolName(c))))
      )
        throw Error("Only reads can be combined. Submit a single write.");
      const edits = calls.map(execute);
      edit = edits[0];
      a.resolved = edit.resolved;
      a.result = multi ? edits.map((e) => e.result) : edit.result;
      if (edit.next) return { ...edit, command: edit.command || a.parsed };
      if (!edit.compose) {
        const key = JSON.stringify(a.parsed);
        if (seen.has(key))
          throw Error("Already read these fields. Choose an edit or clarify.");
        seen.add(key);
        results = edits.map((e) => JSON.stringify(e.result));
      }
    } catch (err) {
      if (
        err instanceof Clarification ||
        repairs >= 2 ||
        turn === turnLimit - 1
      )
        throw err;
      a.issue = err.message.slice(0, 260);
      results = ["Rejected: " + a.issue + " Correct the command or clarify."];
      repairs++;
    }
    if (turn === turnLimit - 1) break;
    if (edit?.compose) {
      phase("Prepare custom layout");
      nextAttempt();
      $("latest").textContent = "Designing custom layout…";
      const w = state.widgets[edit.compose - 1];
      if (edit.controls?.length) {
        const component = validateComponent(w, {
          controls: edit.controls,
          sections: ["items"],
          fields: ["label", "value", "bar"],
          layout: "rows",
          columns: 1,
        });
        const widgets = state.widgets.slice();
        widgets[edit.compose - 1] = { ...w, composition: undefined, component };
        return {
          next: { ...state, widgets },
          command: a.parsed,
          preview: edit.compose,
        };
      }
      if (edit.interactive)
        return designComponent(run, edit.compose, signal, phase, checkCurrent);
      let plan: Attempt = {
        raw: "",
        mode: "Custom layout",
        native: false,
        prefill: false,
      };
      run.attempts.push(plan);
      await completion(
        JSON.stringify(compositionRequest(run, w, plan)),
        signal,
        plan,
        phase,
      );
      phase("Validate custom layout");
      checkCurrent();
      // Some Inkling configurations exhaust the layout budget before emitting JSON.
      if (plan.finish === "length" && !plan.raw && prefill) {
        nextAttempt();
        const system = plan.layoutPrompt;
        plan = {
          mode: "Layout retry",
          raw: "",
          prefill: true,
          layoutPrompt: system,
        };
        run.attempts.push(plan);
        const request = planningRequest({ ...run, system }, [], plan, "{");
        request.max_tokens = 384;
        await completion(JSON.stringify(request), signal, plan, phase);
        plan.raw = "{" + plan.raw;
        phase("Validate layout retry");
        checkCurrent();
      }
      if (plan.finish !== "stop")
        throw Error("Incomplete layout. No changes applied.");
      const proposal = JSON.parse(plan.raw);
      if (Array.isArray(proposal?.sections) && proposal.sections.length === 0) {
        nextAttempt();
        return designComponent(run, edit.compose, signal, phase, checkCurrent);
      }
      plan.parsed = validatePlan(w, proposal);
      const widgets = state.widgets.slice();
      widgets[edit.compose - 1] = {
        ...w,
        component: undefined,
        composition: plan.parsed,
      };
      return { next: { ...state, widgets }, command: a.parsed };
    }
    if (run.native && a.calls?.[0]?.id)
      history.push(
        { role: "assistant", content: null, tool_calls: a.calls },
        ...a.calls.map((call, i) => ({
          role: "tool",
          tool_call_id: call.id,
          content: results[i] ?? results[0],
        })),
      );
    else {
      if (a.raw) history.push({ role: "assistant", content: a.raw });
      history.push({
        role: "user",
        content:
          "Tool result: " +
          results[0] +
          "\nContinue with one " +
          (run.native ? "function call." : "JSON array."),
      });
    }
    phase("Prepare follow-up");
    nextAttempt();
  }
  throw Error("Tool call limit reached. No changes were applied.");
}
