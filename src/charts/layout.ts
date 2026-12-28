const sectionKinds = [
  "total",
  "average",
  "highest",
  "lowest",
  "median",
  "range",
  "tiles",
  "rows",
];
const fieldKinds = ["rank", "label", "value", "share", "bar", "dot"];
const planSchema = {
  type: "object",
  additionalProperties: false,
  required: ["sections", "fields", "columns"],
  properties: {
    sections: {
      type: "array",
      items: { type: "string", enum: sectionKinds },
      maxItems: 8,
    },
    fields: {
      type: "array",
      items: { type: "string", enum: fieldKinds },
      maxItems: 6,
    },
    columns: { type: "integer", enum: [1, 2, 3, 4, 5, 6, 7, 8] },
  },
};
function compositionRequest(run, w, a) {
  const view = project(w);
  a.layoutPrompt =
    "Design one custom chart body. Return JSON only. Choose ordered sections from total, average, highest, lowest, median, range, tiles, rows. " +
    "At most one repeating section (tiles or rows). Its ordered fields can be rank (descending value), dot, label, value, share (% of visible total), bar. Include label and value for items. Choose 1-8 columns for tiles. No duplicates. " +
    'Use empty sections if the request needs other data or unsupported elements. Example: {"sections":["highest","rows"],"fields":["rank","label","bar","value"],"columns":1}. ' +
    "Local chart metadata: " +
    JSON.stringify({
      type: w.type,
      items: view.values.length,
      unit: units[view.source],
      current: w.composition,
    });
  return {
    model: run.model,
    temperature: 0,
    stream: !run.legacy,
    stream_options: run.legacy ? undefined : { include_usage: true },
    reasoning_effort: "none",
    max_tokens: 384,
    messages: [
      { role: "system", content: a.layoutPrompt },
      { role: "user", content: run.prompt },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "widget_layout", strict: true, schema: planSchema },
    },
  };
}
function validatePlan(w: Widget, plan): LayoutPlan {
  const list = (a, allowed, max) =>
    Array.isArray(a) &&
    a.length <= max &&
    new Set(a).size === a.length &&
    a.every((k) => allowed.includes(k));
  if (
    !simpleChart(w) ||
    !plan ||
    typeof plan !== "object" ||
    Object.keys(plan).length !== 3 ||
    !list(plan.sections, sectionKinds, 8) ||
    !list(plan.fields, fieldKinds, 6) ||
    ![1, 2, 3, 4, 5, 6, 7, 8].includes(plan.columns)
  )
    throw Error("Invalid custom layout. No changes applied.");
  const { sections, fields } = plan;
  if (!sections.length)
    throw Error(
      "This request needs elements or data outside the custom layout tools.",
    );
  const repeat = sections.filter((s) => s === "rows" || s === "tiles");
  if (
    repeat.length > 1 ||
    (repeat.length && !(fields.includes("label") && fields.includes("value")))
  )
    throw Error("Use one set of tiles or rows with labels and values.");
  const values = project(w).values;
  if (
    fields.includes("share") &&
    (!values.some(Boolean) || values.some((n) => n < 0))
  )
    throw Error("Shares require nonnegative data and a positive total.");
  return plan;
}
function renderPlan(w) {
  const { sections, fields, columns } = w.composition;
  const palette = chartColors(w),
    sum = w.values.reduce((a, b) => a + b, 0),
    max = Math.max(...w.values.map(Math.abs)) || 1;
  const items = w.values.map((n, i) => ({
    n,
    label: esc(w.labels[i]),
    ink: palette[i % palette.length],
  }));
  const ranked = [...items].sort((a, b) => b.n - a.n);
  const display = (n) =>
    formatValue(w, n).replace(
      / (workouts?|orders?)$/,
      ' <span class="suffix">$1</span>',
    );
  function item(r, tile) {
    const value = formatValue(w, r.n),
      rank = ranked.findIndex((x) => x.n === r.n) + 1;
    const parts = {
      label: "<span>" + r.label + "</span>",
      value: "<strong>" + display(r.n) + "</strong>",
      dot: '<i class=dot style="background:var(--ink)"></i>',
      rank: "<small>#" + rank + "</small>",
      share: "<small>" + ((100 * r.n) / sum).toFixed(1) + "%</small>",
      bar:
        '<div class=track><i style="background:var(--ink);width:' +
        (Math.abs(r.n) * 100) / max +
        '%"></i></div>',
    };
    const tip =
      w.options?.tooltips === "off"
        ? ""
        : ' title="' + r.label + " · " + value + '"';
    return (
      '<div class="' +
      (tile ? "tile" : "custom-row") +
      '" style="--ink:' +
      r.ink +
      '"' +
      tip +
      ">" +
      fields.map((k) => parts[k]).join("") +
      "</div>"
    );
  }
  return (
    "<div class=composition>" +
    sections
      .map((s) => {
        if (s === "tiles" || s === "rows") {
          const tile = s === "tiles",
            ordered =
              fields.includes("rank") && !w.options?.sort ? ranked : items;
          return (
            '<div class="' +
            s +
            '" style="--cols:' +
            Math.min(columns, items.length) +
            '">' +
            ordered.map((r) => item(r, tile)).join("") +
            "</div>"
          );
        }
        const r =
          s === "highest" ? ranked[0] : s === "lowest" ? ranked.at(-1) : null;
        const mid = (items.length - 1) / 2;
        const value = r
          ? r.n
          : s === "average"
            ? sum / items.length
            : s === "range"
              ? ranked[0].n - ranked.at(-1).n
              : s === "median"
                ? (ranked[Math.floor(mid)].n + ranked[Math.ceil(mid)].n) / 2
                : sum;
        return (
          '<div class=stat style="--ink:' +
          (r?.ink || palette[0]) +
          '"><small>' +
          s[0].toUpperCase() +
          s.slice(1) +
          (r ? " · " + r.label : "") +
          "</small><strong>" +
          display(value) +
          "</strong></div>"
        );
      })
      .join("") +
    "</div>"
  );
}
