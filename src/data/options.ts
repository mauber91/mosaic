const simpleChart = (w) => ["bar", "line", "donut"].includes(w.type);
const kpiSources = {
  "spending/total": initial.widgets[0],
  "orders/count": initial.widgets[1],
  "delivery/on-time": initial.widgets[2],
};
function sourceOf(w) {
  if (w.query) return w.query.source;
  if (w.type === "kpi")
    return (
      Object.keys(kpiSources).find(
        (key) =>
          kpiSources[key].value === w.value &&
          JSON.stringify(kpiSources[key].values) === JSON.stringify(w.values),
      ) || ""
    );
  if (w.type === "grouped") return "workouts/" + w.by;
  if (!simpleChart(w)) return "";
  return (
    Object.keys(series).find(
      (key) =>
        series[key].labels.length === w.labels.length &&
        w.labels.every(
          (label, i) =>
            series[key].labels[i] === label &&
            series[key].values[i] === w.values[i],
        ),
    ) || ""
  );
}
const units = {
  "spending/total": "$M",
  "orders/count": "orders",
  "delivery/on-time": "%",
  "workouts/day": "workouts",
  "workouts/category": "workouts",
  "spending/month": "$M",
  "spending/country": "$K",
  "spending/category": "%",
  "overdue/supplier": "orders",
};
const optionGroups = {
  data: {
    source: Object.keys(series),
    metric: ["spending", "workouts", "overdue"],
    grouping: ["day", "category", "country", "month", "supplier"],
    aggregation: ["sum", "average", "min", "max"],
    filter: "label list",
  },
  formatting: {
    unit: ["default", "auto", "none", "workouts", "orders", "$K", "$M", "%"],
    precision: ["auto", ...Array.from({ length: 11 }, (_, i) => String(i))],
    currency: ["default", "auto", "USD", "none"],
    percentage: ["off", "on"],
  },
  appearance: {
    border: ["default", "none", "accent", "dashed"],
    shadow: ["default", "none", "soft", "strong"],
  },
  layout: {
    height: ["auto", "medium", "tall"],
    spacing: ["default", "compact", "roomy"],
  },
  behavior: {
    sort: ["default", "asc", "desc", "label"],
    tooltips: ["on", "off"],
    interaction: ["none", "highlight"],
    animation: ["on", "off"],
  },
};
const unitOf = (w) => w.result?.metrics[0].unit ?? units[sourceOf(w)];
const optionsCatalog = Object.assign({}, ...Object.values(optionGroups));
function capabilities(w) {
  const chart = simpleChart(w),
    grouped = w.type === "grouped",
    source = sourceOf(w);
  const schema: Record<string, Record<string, any>> = structuredClone(
    optionGroups,
  );
  Object.assign(schema.appearance, properties[w.type], { title: "text" });
  schema.layout.width = gridWidths;
  schema.layout.position = "moveWidget";
  if (!chart && !grouped) {
    schema.data =
      w.type === "table"
        ? { filter: "label list" }
        : w.type === "kpi"
          ? { source: Object.keys(kpiSources) }
          : {};
    schema.formatting =
      w.type === "note"
        ? {}
        : {
            precision: schema.formatting.precision,
            unit: ["default", "auto", "none"],
          };
    if (source === "spending/total")
      schema.formatting.currency = optionGroups.formatting.currency;
    delete schema.behavior.tooltips;
    if (w.type !== "table") delete schema.behavior.sort;
  } else {
    if (grouped) {
      schema.data = { grouping: ["day", "category"], filter: "label list" };
    } else if (!source.startsWith("workouts/")) delete schema.data.aggregation;
    schema.formatting.unit = [
      ...new Set(["default", "auto", "none", units[source]].filter(Boolean)),
    ];
    if (!units[source]?.startsWith("$")) delete schema.formatting.currency;
  }
  if (w.query) {
    schema.data = { query: "computed from the data catalog" };
    if (chart || w.type === "table") schema.data.filter = "label list";
    if (w.type === "vega") {
      schema.formatting = {};
      schema.behavior.tooltips = ["on", "off"];
    } else {
      schema.formatting.unit = ["default", "auto", "none"];
      if (unitOf(w)?.startsWith("$"))
        schema.formatting.currency = optionGroups.formatting.currency;
      if (unitOf(w) === "%") delete schema.formatting.percentage;
    }
  }
  return schema;
}
function currentOptions(w) {
  const source = sourceOf(w),
    [metric, grouping] = source.split("/");
  const defaults = { source, metric, grouping, filter: "" };
  const fields = Object.assign({}, ...Object.values(capabilities(w)));
  return Object.fromEntries(
    Object.keys(optionsCatalog)
      .filter((k) => Object.hasOwn(fields, k))
      .map((k) => [k, w.options?.[k] ?? defaults[k] ?? fields[k][0]]),
  );
}
function configureOptions(w, changes) {
  const options = { ...w.options };
  const { source, metric, grouping, ...rest } = changes;
  if (source !== undefined || metric !== undefined || grouping !== undefined) {
    if (w.query)
      throw Error(
        "Replace this widget with a new query to change its data source.",
      );
    const [oldMetric, oldGroup] = sourceOf(w).split("/");
    const key = source ?? (metric || oldMetric) + "/" + (grouping || oldGroup);
    const [m, g] = key.split("/");
    const kpi = w.type === "kpi";
    if (
      !Object.hasOwn(kpi ? kpiSources : series, key) ||
      (metric && metric !== m) ||
      (grouping && grouping !== g) ||
      !(kpi || simpleChart(w) || w.type === "grouped")
    )
      throw Error("Choose a supported local metric and grouping.");
    if (sourceOf(w) !== key) {
      const chart = kpi ? kpiSources[key] : makeChart(w.type, m, g);
      w = {
        ...w,
        ...chart,
        width: w.width,
        title:
          kpi || w.title === series[sourceOf(w)]?.title ? chart.title : w.title,
      };
      for (const k of ["filter", "aggregation", "currency"]) delete options[k];
      if (options.unit !== "auto" && options.unit !== "none")
        delete options.unit;
    }
  }
  const allowed = Object.assign({}, ...Object.values(capabilities(w)));
  for (const [k, v] of Object.entries(rest)) {
    if (!Object.hasOwn(optionsCatalog, k) || !Object.hasOwn(allowed, k))
      throw Error("Unsupported widget option " + k);
    if (k === "filter") {
      if (typeof v !== "string" || v.length > 160 || v.includes("<|"))
        throw Error("Use a short list of labels.");
      if (!v || v === "all") delete options.filter;
      else options.filter = v;
      continue;
    }
    const rule = allowed[k],
      value = String(v);
    if (k === "unit" && value === "auto" && !unitOf(w) && w.type !== "table")
      throw Error(
        "This chart has no known unit. Choose a local dataset first.",
      );
    if (!rule.includes(value))
      throw Error("Choose " + rule.join(", ") + " for " + k + ".");
    if (value === rule[0]) delete options[k];
    else options[k] = value;
  }
  const next = { ...w, options };
  project(next); // Validate filters and derived values before any state is published.
  if (next.composition) validatePlan(next, next.composition);
  return next;
}
function project(w) {
  const o = w.options || {},
    source = sourceOf(w);
  const labels =
    w.type === "table"
      ? w.rows.map((r) => r[0])
      : w.type === "grouped"
        ? series[source].labels
        : w.labels;
  if (!labels || !labels.length) return w;
  const column =
    w.type === "table"
      ? w.rows[0].findIndex((x) => Number.isFinite(parseFloat(x)))
      : -1;
  const filter = (o.filter || "").toLowerCase();
  const names = filter
    .replace(/^!/, "")
    .split(",")
    .map((x) => analytics.resolveLabel(labels, x.trim()));
  if (filter && names.includes(undefined))
    throw Error(
      "Filter by existing labels. Available labels include " +
        labels.slice(0, 7).join(", ") +
        ".",
    );
  const records = labels
    .map((label, i) => {
      let value =
        w.type === "table"
          ? w.rows[i][Math.max(0, column)]
          : w.type === "grouped"
            ? series[source].values[i]
            : w.values[i];
      if (o.aggregation) {
        const points =
          source === "workouts/day"
            ? workoutGroups.map((g) => g[1][i])
            : workoutGroups[i][1];
        value =
          o.aggregation === "average"
            ? value / points.length
            : Math[o.aggregation](...points);
      }
      return { label, value, i };
    })
    .filter(
      (r) => !filter || names.includes(r.label) !== filter.startsWith("!"),
    );
  if (!records.length) throw Error("This filter would hide every row.");
  if (o.sort === "label")
    records.sort((a, b) => String(a.label).localeCompare(String(b.label)));
  if (["asc", "desc"].includes(o.sort))
    records.sort(
      (a, b) =>
        (o.sort === "desc" ? -1 : 1) *
        (w.type === "table"
          ? String(a.value).localeCompare(String(b.value), "en", {
              numeric: true,
            })
          : a.value - b.value),
    );
  if (w.type === "table")
    return { ...w, rows: records.map((r) => w.rows[r.i]) };
  const total = records.reduce((n, r) => n + r.value, 0);
  if (w.type === "donut" && !total)
    throw Error("A donut needs at least one positive value.");
  if (o.percentage === "on" && (total <= 0 || records.some((r) => r.value < 0)))
    throw Error("Shares require nonnegative values and a positive total.");
  return {
    ...w,
    source,
    labels: records.map((r) => r.label),
    indices: records.map((r) => r.i),
    values: records.map((r) =>
      o.percentage === "on" ? (100 * r.value) / total : r.value,
    ),
    total,
  };
}
