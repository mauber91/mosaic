// The model chooses a UI tree. Only this fixed renderer runs in the opaque frame.
const componentChoices = {
  controls: ["search", "minimum", "sort", "select"],
  sections: ["count", "average", "highest", "lowest", "items"],
  fields: ["label", "value", "bar", "meter", "rank", "dot"],
  layout: ["cards", "rows", "columns"],
  columns: [1, 2, 3, 4, 5, 6],
};
function validateComponent(w: Widget, plan): ComponentPlan {
  if (
    !simpleChart(w) ||
    !plan ||
    Object.keys(plan).length !== Object.keys(componentChoices).length
  )
    throw Error("Expected a component for a category or trend chart.");
  for (const [key, choices] of Object.entries(componentChoices)) {
    const list = ["controls", "sections", "fields"].includes(key)
      ? plan[key]
      : [plan[key]];
    if (
      !Array.isArray(list) ||
      list.length > choices.length ||
      new Set(list).size !== list.length ||
      list.some((v) => !(choices as unknown[]).includes(v))
    )
      throw Error("Invalid component " + key + ".");
  }
  if (
    !plan.sections.includes("items") ||
    !plan.fields.includes("value") ||
    !plan.fields.includes("label")
  )
    throw Error("Include items with their original labels and values.");
  return plan;
}
async function designComponent(
  run: DashboardRun,
  id: number,
  signal: AbortSignal,
  phase: Phase,
  checkCurrent: () => void,
) {
  const w = state.widgets[id - 1],
    a: Attempt = {
      mode: "Interactive component",
      raw: "",
      native: false,
      prefill: false,
    };
  run.attempts.push(a);
  const properties = {};
  for (const [key, choices] of Object.entries(componentChoices)) {
    const item = {
      type: key === "columns" ? "integer" : "string",
      enum: choices,
    };
    properties[key] = ["columns", "layout"].includes(key)
      ? item
      : { type: "array", items: item, maxItems: choices.length };
  }
  a.layoutPrompt =
    'Design a local interactive chart. Choose ordered controls (minimum is a slider, select filters by category), sections including items, and fields including label and value. No duplicates. Preserve data. If impossible return empty sections. Return one compact JSON object, no prose. Example: {"controls":["sort"],"sections":["highest","items"],"fields":["label","bar","value"],"layout":"rows","columns":1}. Widget: ' +
    w.title;
  await completion(
    JSON.stringify({
      model: run.model,
      temperature: 0,
      max_tokens: 300,
      reasoning_effort: "none",
      stream: !run.legacy,
      stream_options: run.legacy ? undefined : { include_usage: true },
      messages: [
        { role: "system", content: a.layoutPrompt },
        { role: "user", content: run.prompt },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "component",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: Object.keys(properties),
            properties,
          },
        },
      },
    }),
    signal,
    a,
    phase,
  );
  phase("Validate component");
  checkCurrent();
  if (a.finish !== "stop") throw Error("Incomplete component design.");
  const proposal = JSON.parse(a.raw);
  if (!proposal.sections?.length)
    throw new Clarification(
      "This component needs additional data or controls. Try a search, category selector, sort or minimum slider.",
    );
  a.parsed = validateComponent(w, proposal);
  const widgets = state.widgets.slice();
  widgets[id - 1] = { ...w, composition: undefined, component: a.parsed };
  return {
    next: { ...state, widgets },
    command: ["component", id, "search", "minimum"],
    preview: id,
  };
}
function previewComponent(w) {
  const dialog = $("preview");
  $("previewName").textContent = w.title;
  $("previewBody").style.background = backgroundHex(w.style?.background);
  $("previewBody").innerHTML = componentFrame(project(w));
  dialog.returnValue = "";
  return new Promise((resolve) => {
    dialog.onclose = () => {
      $("previewBody").replaceChildren();
      resolve(dialog.returnValue === "apply");
    };
    dialog.showModal();
  });
}
function componentFrame(w) {
  const plan = validateComponent(w, w.component),
    palette = chartColors(w);
  const rows = w.values.map((n, i) => ({
    n,
    label: String(w.labels[i]),
    ink: palette[i % palette.length],
    text: formatValue(w, n),
  }));
  const nonce = crypto.randomUUID();
  const frame = document.createElement("iframe");
  frame.className = "component";
  frame.title = w.title + " interactive view";
  frame.setAttribute("sandbox", "allow-scripts");
  const payload = JSON.stringify({ plan, rows }).replaceAll("<", "\\u003c");
  frame.srcdoc =
    "<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'nonce-" +
    nonce +
    "'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\"><style>" +
    "body{margin:2px;font:14px system-ui;color:" +
    (darkBackground(backgroundHex(w.style?.background)) ? "white" : "#20293d") +
    "}" +
    "header,article{display:flex;flex-wrap:wrap;align-items:center;gap:9px}label{display:grid;gap:4px;font-size:12px}" +
    "input,select{font:inherit;padding:6px;border:1px solid #9998;border-radius:7px;max-width:140px}" +
    "section{display:grid;gap:8px;margin-top:12px}article,p{padding:12px;border-radius:10px;background:#8882;overflow-wrap:anywhere;min-width:0}" +
    'strong{font-size:18px}i{height:7px;display:block;border-radius:5px}meter{width:100%}</style><body><script nonce="' +
    nonce +
    '">(' +
    componentRuntime.toString() +
    ")(" +
    payload +
    ")</script>";
  return frame.outerHTML;
}
function componentRuntime({ plan, rows }) {
  function element(parent, tag, text?: string) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  }
  const header = element(document.body, "header"),
    output = element(document.body, "main"),
    inputs: Record<string, HTMLInputElement | HTMLSelectElement> = {};
  output.setAttribute("aria-live", "polite");
  const lo = Math.min(...rows.map((r) => r.n)),
    hi = Math.max(...rows.map((r) => r.n));
  for (const key of plan.controls) {
    const label = element(header, "label");
    const title = element(
      label,
      "span",
      {
        select: "Category",
        sort: "Order",
        search: "Search",
        minimum: "Minimum",
      }[key],
    );
    const input = (inputs[key] = element(
      label,
      key === "select" || key === "sort" ? "select" : "input",
    ));
    if (key === "sort")
      for (const name of [
        "Original",
        "Highest first",
        "Lowest first",
        "Alphabetical",
      ])
        input.add(new Option(name));
    if (key === "select") {
      input.add(new Option("All", ""));
      rows.forEach((r) => input.add(new Option(r.label, r.label)));
    }
    if (key === "search") input.type = "search";
    if (key === "minimum") {
      Object.assign(input, {
        type: "range",
        min: lo,
        max: hi,
        step: rows.every((r) => Number.isInteger(r.n)) ? "1" : "any",
        value: lo,
      });
      const update = () =>
        (title.textContent =
          "Minimum · " + Number(input.value).toLocaleString());
      input.oninput = update;
      update();
    }
    input.addEventListener("input", render);
  }
  function render() {
    output.replaceChildren();
    const list = rows.filter(
      (r) =>
        r.n >= Number(inputs.minimum?.value ?? lo) &&
        r.label
          .toLowerCase()
          .includes(inputs.search?.value.toLowerCase() || "") &&
        (!inputs.select?.value || inputs.select.value === r.label),
    );
    if (!list.length) return element(output, "p", "No matching values");
    const ranked = [...list].sort((a, b) => b.n - a.n);
    if ((inputs.sort as HTMLSelectElement)?.selectedIndex)
      list.sort(
        [
          null,
          (a, b) => b.n - a.n,
          (a, b) => a.n - b.n,
          (a, b) => a.label.localeCompare(b.label),
        ][(inputs.sort as HTMLSelectElement).selectedIndex],
      );
    for (const key of plan.sections) {
      if (key !== "items") {
        const r = key === "highest" ? ranked[0] : ranked.at(-1);
        const text =
          key === "count"
            ? list.length
            : key === "average"
              ? (
                  list.reduce((n, r) => n + r.n, 0) / list.length
                ).toLocaleString()
              : r.label + " · " + r.text;
        element(
          output,
          "p",
          key[0].toUpperCase() + key.slice(1) + " · " + text,
        );
        continue;
      }
      const grid = element(output, "section");
      if (plan.layout !== "rows")
        grid.style.gridTemplateColumns =
          "repeat(" +
          Math.min(
            plan.columns,
            list.length,
            Math.max(1, Math.floor(innerWidth / 128)),
          ) +
          ",minmax(0,1fr))";
      for (const r of list) {
        const card = element(grid, "article");
        card.style.borderLeft = "3px solid " + r.ink;
        if (plan.layout === "columns") card.style.flexDirection = "column";
        for (const field of plan.fields) {
          if (field === "bar" || field === "dot") {
            const bar = element(card, "i");
            bar.style.background = r.ink;
            bar.style.width =
              field === "dot"
                ? "7px"
                : (100 * Math.abs(r.n)) /
                    (Math.max(Math.abs(lo), Math.abs(hi)) || 1) +
                  "%";
          } else if (field === "meter")
            Object.assign(element(card, "meter"), {
              min: Math.min(0, lo),
              max: hi || 1,
              value: r.n,
            });
          else
            element(
              card,
              field === "value" ? "strong" : "span",
              field === "rank"
                ? "#" + (ranked.indexOf(r) + 1)
                : field === "label"
                  ? r.label
                  : r.text,
            );
        }
      }
    }
  }
  window.onresize = render;
  render();
}
