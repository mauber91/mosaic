// Analytical sources are independent. A shared label or matching total is not a join key.
function createAnalytics(initial, series, days, workoutGroups) {
  const sources: Record<
    string,
    {
      id: string;
      description: string;
      dimensions: string[];
      measures: Record<string, string>;
      rows: Record<string, string | number>[];
    }
  > = {};
  function register(id, description, dimensions, measures, rows) {
    sources[id] = { id, description, dimensions, measures, rows };
  }
  register(
    "watchlist",
    "One row per watched supplier",
    ["supplier", "country"],
    { open_orders: "orders", overdue: "orders", on_time_delivery: "%" },
    initial.widgets[5].rows.map(
      ([supplier, country, open_orders, overdue, rate]) => ({
        supplier,
        country,
        open_orders,
        overdue,
        on_time_delivery: parseFloat(rate),
      }),
    ),
  );
  register(
    "workouts",
    "Workout counts per day and category",
    ["day", "category"],
    { workouts: "workouts" },
    days.flatMap((day, i) =>
      workoutGroups.map(([category, values]) => ({
        day,
        category,
        workouts: values[i],
      })),
    ),
  );
  for (const [id, dim, key, unit] of [
    ["monthly_spend", "month", "spend", "$M"],
    ["country_spend", "country", "spend", "$K"],
    ["category_mix", "category", "share", "%"],
  ]) {
    const s = series["spending/" + dim];
    register(
      id,
      s.title + " · independent totals",
      [dim],
      { [key]: unit },
      s.labels.map((name, i) => ({ [dim]: name, [key]: s.values[i] })),
    );
  }
  const numbers = initial.widgets
    .slice(0, 3)
    .map((w) => Number(w.value.replace(/[$M%,]/g, "")));
  register(
    "overview",
    "One sourcing snapshot, no breakdown",
    [],
    { spend: "$M", purchase_orders: "orders", on_time_delivery: "%" },
    [
      {
        spend: numbers[0],
        purchase_orders: numbers[1],
        on_time_delivery: numbers[2],
      },
    ],
  );

  function source(id) {
    if (typeof id !== "string" || !Object.hasOwn(sources, id))
      throw Error("Unknown dataset. Choose a source from the catalog.");
    return sources[id];
  }
  const distinct = (s, k) => [...new Set(s.rows.map((r) => r[k]))];
  function listDatasets() {
    return Object.values(sources).map(
      ({ id, description, dimensions, measures, rows }) => ({
        id,
        description,
        dimensions,
        measures,
        count: rows.length,
      }),
    );
  }
  function describeDataset(id) {
    const s = source(id);
    return {
      ...listDatasets().find((d) => d.id === id),
      labels: Object.fromEntries(s.dimensions.map((k) => [k, distinct(s, k)])),
    };
  }
  const sampleData = (id) => source(id).rows.slice(0, 5);
  const display = (key) =>
    key.replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
  function object(value, keys, label) {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      (keys && Object.keys(value).some((k) => !keys.includes(k)))
    )
      throw Error("Invalid " + label + " fields.");
  }
  function list(x) {
    if (x == null || x === "" || x === "none") return [];
    const a = Array.isArray(x) ? x : typeof x === "string" ? x.split(",") : [x];
    if (!a.length || a.some((v) => typeof v !== "string" || !v.trim()))
      throw Error("Expected a list of names.");
    return a.map((v) => v.trim());
  }
  const longNames = {
    mon: "monday",
    tue: "tuesday",
    wed: "wednesday",
    thu: "thursday",
    fri: "friday",
    sat: "saturday",
    sun: "sunday",
    jan: "january",
    feb: "february",
    mar: "march",
    apr: "april",
    jun: "june",
  };
  const lower = (x) => x.toLowerCase();
  function resolveLabel(labels, value) {
    const key = lower(value);
    return (
      labels.find((l) => lower(String(l)) === key) ??
      labels.find((l) => longNames[lower(String(l))] === key)
    );
  }
  function filters(s, where) {
    object(where, [...s.dimensions, ...Object.keys(s.measures)], "filter");
    return Object.entries(where).map(([key, v]) => {
      if (s.dimensions.includes(key)) {
        const labels = distinct(s, key);
        const wanted = list(v).flatMap((x) => {
          if (key === "day" && /^weekends?$/i.test(x)) return days.slice(5);
          if (key === "day" && /^weekdays?$/i.test(x)) return days.slice(0, 5);
          const found = resolveLabel(labels, x);
          if (!found)
            throw Error(
              "Unknown " +
                key +
                " “" +
                x +
                "”. Available values include " +
                labels.slice(0, 7).join(", ") +
                ".",
            );
          return [found];
        });
        return (row) => wanted.includes(row[key]);
      }
      const m =
        typeof v === "number" || typeof v === "string"
          ? String(v)
              .trim()
              .match(/^(>=|<=|>|<|=)?\s*(-?\d+(?:\.\d+)?)%?$/)
          : null;
      if (!m || !Number.isFinite(+m[2]))
        throw Error("Use a numeric filter such as <95 for " + key + ".");
      const [, op = "=", n] = m;
      return (r) =>
        ({
          ">": r[key] > +n,
          "<": r[key] < +n,
          ">=": r[key] >= +n,
          "<=": r[key] <= +n,
          "=": r[key] === +n,
        })[op];
    });
  }
  // Parse a small expression language. Never evaluate model text as JavaScript.
  function measure(s, expression) {
    if (typeof expression !== "string" || expression.length > 120)
      throw Error("Expected a measure expression.");
    const text = lower(expression).replace(/\s/g, "");
    const total = (rows, key) => rows.reduce((sum, r) => sum + r[key], 0);
    if (text === "count()" || text === "count(*)")
      return { unit: "rows", label: "Rows", calc: (rs) => rs.length };
    const pct = text.match(/^100\*sum\((\w+)\)\/sum\((\w+)\)$/);
    const m = pct
      ? [null, "pct", pct[1], pct[2]]
      : text.match(
          /^(sum|avg|average|min|max|pct|ratio|difference)\((\w+)(?:,(\w+))?\)$/,
        ) ||
        (Object.hasOwn(s.measures, text)
          ? [null, s.measures[text] === "%" ? "avg" : "sum", text]
          : null);
    if (!m)
      throw Error(
        "Use sum, avg, min, max, count(), pct, ratio or difference on available fields.",
      );
    const [, op, k, b] = m;
    const pair = ["pct", "ratio", "difference"].includes(op);
    if (
      pair !== !!b ||
      !Object.hasOwn(s.measures, k) ||
      (b && !Object.hasOwn(s.measures, b))
    )
      throw Error("Check the measure names in " + s.id + ".");
    const unit = s.measures[k];
    if (pair && unit !== s.measures[b] && op !== "ratio")
      throw Error("These measures have incompatible units.");
    if (op === "sum" && unit === "%" && k !== "share")
      throw Error("Delivery percentages cannot be summed. Try an average.");
    return {
      unit: op === "pct" ? "%" : op === "ratio" ? "" : unit,
      label:
        display(k) +
        (b ? (op === "difference" ? " − " : " / ") + display(b) : ""),
      calc(rows) {
        const a = total(rows, k);
        if (op === "sum") return a;
        if (op === "avg" || op === "average") return a / rows.length;
        if (op === "min" || op === "max")
          return Math[op](...rows.map((r) => r[k]));
        const d = total(rows, b);
        if (op === "difference") return a - d;
        if (!d) throw Error("Cannot divide by a zero total.");
        return (a / d) * (op === "pct" ? 100 : 1);
      },
    };
  }

  const queryKeys = [
    "source",
    "group",
    "value",
    "second",
    "where",
    "sort",
    "limit",
  ];
  const viewKeys = [
    "title",
    "view",
    "width",
    "mark",
    "shape",
    "opacity",
    "detail",
    "xOffset",
    "yOffset",
    "interpolate",
    "x",
    "y",
    "color",
    "size",
    "highlight",
    "palette",
    "background",
  ];
  function queryData(query) {
    object(query, queryKeys, "query");
    const { source: id, group, value, second, where = {}, sort, limit } = query;
    const s = source(id);
    const groups = list(group);
    if (
      new Set(groups).size !== groups.length ||
      groups.some((g) => !s.dimensions.includes(g))
    )
      throw Error(
        "Cannot group " +
          id +
          " by " +
          groups.join(", ") +
          ". Available dimensions: " +
          (s.dimensions.join(", ") || "none") +
          ".",
      );
    const tests = filters(s, where);
    const selected = s.rows.filter((r) => tests.every((t) => t(r)));
    if (!selected.length)
      throw Error(
        "No " + id.replaceAll("_", " ") + " rows match those filters.",
      );
    const metrics = [measure(s, value)];
    if (second !== undefined) metrics.push(measure(s, second));
    const buckets = new Map();
    for (const r of selected) {
      const key = JSON.stringify(groups.map((k) => r[k]));
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(r);
    }
    const rows = Array.from(buckets.values(), (bucket) => {
      const r = Object.fromEntries(groups.map((k) => [k, bucket[0][k]]));
      metrics.forEach((m, i) => {
        const n = m.calc(bucket);
        if (!Number.isFinite(n))
          throw Error("The result is not a finite number.");
        r[i ? "second" : "value"] = n;
      });
      return r;
    });
    if (sort === "desc" || sort === "asc")
      rows.sort((a, b) => (sort === "desc" ? -1 : 1) * (a.value - b.value));
    else if (sort === "label" && groups.length)
      rows.sort((a, b) => a[groups[0]].localeCompare(b[groups[0]]));
    else if (sort && sort !== "default")
      throw Error("Use asc or desc for numeric sorting.");
    if (limit != null && (!Number.isInteger(limit) || limit < 1 || limit > 500))
      throw Error("Choose a limit of 1–500 rows.");
    return {
      groups,
      metrics: metrics.map(({ unit, label }) => ({ unit, label })),
      rows: rows.slice(0, limit ?? 500),
    };
  }
  function queryOf(plan) {
    return Object.fromEntries(
      queryKeys.filter((k) => Object.hasOwn(plan, k)).map((k) => [k, plan[k]]),
    );
  }
  const standard = ["kpi", "table", "bar", "line", "donut"];
  const views = [
    ...standard,
    "heatmap",
    "scatter",
    "bubble",
    "area",
    "stacked",
    "grouped",
    "histogram",
    "layered",
    "vega",
  ];
  const marks = [
    "rect",
    "point",
    "circle",
    "square",
    "line",
    "area",
    "bar",
    "tick",
    "trail",
    "rule",
  ];
  function encoding(plan, result) {
    const { groups, metrics } = result;
    const heat = plan.view === "heatmap",
      scatter = ["scatter", "bubble"].includes(plan.view);
    const mark =
      {
        heatmap: "rect",
        scatter: "circle",
        bubble: "circle",
        stacked: "bar",
        grouped: "bar",
        area: "area",
        histogram: "bar",
        layered: "bar",
      }[plan.view] || plan.mark;
    if (
      plan.interpolate !== undefined &&
      (!["line", "area"].includes(mark) ||
        ![
          "linear",
          "step",
          "step-before",
          "step-after",
          "monotone",
          "basis",
        ].includes(plan.interpolate))
    )
      throw Error("Choose a supported line or area interpolation.");
    if (!marks.includes(mark))
      throw Error("Choose a supported Vega-Lite mark.");
    if (plan.view === "histogram") {
      if (!groups.length || metrics.length !== 1)
        throw Error("Group the observations before binning their values.");
      return { mark, channels: { x: "value" } };
    }
    if (["grouped", "stacked"].includes(plan.view) && groups.length !== 2)
      throw Error("Grouped and stacked bars need two dimensions.");
    if (
      plan.view === "layered" &&
      (metrics.length !== 2 ||
        groups.length !== 1 ||
        metrics[0].unit !== metrics[1].unit)
    )
      throw Error(
        "Overlay two measures in the same units, grouped by one dimension.",
      );
    const fields = [
      ...groups,
      "value",
      ...(metrics.length > 1 ? ["second"] : []),
    ];
    const channels: Record<string, string> = {
      x: plan.x ?? (scatter ? "value" : groups[0]),
      y: plan.y ?? (heat ? groups[1] : scatter ? "second" : "value"),
      color: plan.color ?? (heat ? "value" : scatter ? groups[0] : groups[1]),
      size: plan.size ?? (plan.view === "bubble" ? "value" : undefined),
    };
    for (const key of ["shape", "opacity", "detail", "xOffset", "yOffset"]) {
      if (plan[key] === undefined) continue;
      if (
        plan.view !== "vega" ||
        (key === "shape" && mark !== "point") ||
        (key.endsWith("Offset") && !groups.includes(plan[key]))
      )
        throw Error("Choose compatible Vega channels.");
      channels[key] = plan[key];
    }
    if (plan.view === "grouped") channels.xOffset = groups[1];
    const used = Object.values(channels).filter((k) => k !== undefined);
    if (plan.view === "layered") used.push("second");
    if (
      !channels.x ||
      (!channels.y && !(heat && groups.length === 1)) ||
      used.some((k) => !fields.includes(k)) ||
      !used.includes("value") ||
      (metrics.length === 2 && !used.includes("second")) ||
      groups.some((k) => !used.includes(k)) ||
      (heat && !groups.length)
    )
      throw Error(
        "Bind chart axes to the grouped fields and selected measures.",
      );
    return { mark, channels };
  }
  function widget(plan) {
    object(plan, [...queryKeys, ...viewKeys, "unit", "percentage"], "widget");
    const { view, title, width, highlight } = plan;
    if (
      !views.includes(view) ||
      typeof title !== "string" ||
      !title.trim() ||
      title.length > 160 ||
      title.includes("<|")
    )
      throw Error("Each widget needs a supported view and a short title.");
    if (width !== undefined && !gridWidths.includes(width))
      throw Error("Use a valid grid width.");
    if (highlight && !["max", "min"].includes(highlight))
      throw Error("Highlight max or min.");
    const result = queryData(queryOf(plan));
    const { rows, metrics, groups } = result;
    // Some models repeat the display unit when planning a chart. The query
    // owns the unit. Never relabel a measure or convert a rate to shares.
    if (
      (Object.hasOwn(plan, "unit") && plan.unit !== metrics[0].unit) ||
      (Object.hasOwn(plan, "percentage") &&
        !(plan.percentage === "on" && metrics[0].unit === "%"))
    )
      throw Error(
        "Units are derived from the measure. Omit unit and percentage.",
      );
    const type = standard.includes(view) ? view : "vega";
    const simple = ["bar", "line", "donut"].includes(type);
    if (simple && !groups.length)
      throw Error(
        "Choose a grouping for the chart or a KPI for a single total.",
      );
    if (type === "kpi" && rows.length !== 1)
      throw Error("A KPI needs one result. Try a chart or limit to one row.");
    if (metrics.length > 1 && type !== "vega" && type !== "table")
      throw Error("Show the second measure in a table or Vega-Lite chart.");
    if (type === "vega") encoding(plan, result);
    if (
      type === "donut" &&
      (rows.some((r) => r.value < 0) ||
        !rows.some((r) => r.value > 0) ||
        /^(pct|ratio)\(/i.test(plan.value) ||
        plan.value.includes("/"))
    )
      throw Error("A donut needs nonnegative parts of a whole.");
    const w: Widget = {
      type,
      title: title.trim(),
      width:
        width ??
        (type === "kpi" ? 4 : type === "vega" || type === "table" ? 12 : 6),
      query: { ...plan },
      result,
    };
    // Store data bindings separately from editable presentation.
    for (const k of [
      "palette",
      "background",
      "width",
      "title",
      "unit",
      "percentage",
    ])
      delete w.query[k];
    if (type === "table") {
      w.labels = [...groups.map(display), ...metrics.map(measureTitle)];
      w.rows = rows.map((r) => Object.values(r));
    } else if (simple) {
      w.labels = rows.map((r) => groups.map((k) => r[k]).join(" · "));
      w.values = rows.map((r) => r.value);
    } else if (type === "kpi") {
      w.value = rows[0].value;
      w.note = groups.map((k) => rows[0][k]).join(" · ");
      w.values = [];
    }
    for (const key of ["palette", "background"])
      if (plan[key]) w.style = setStyle(w, key, plan[key]).style;
    return w;
  }

  // Check explicit constraints independently of the planner, including when it
  // returns a plausible chart for a less specific question.
  function verifyRequest(request, plans, warn: Warn = () => {}) {
    const q = lower(request);
    const has = (pattern) =>
      new RegExp("\\b(?:" + pattern + ")\\b", "i").test(q);
    const spending = has("spend|spending|spent|expenditure");
    const byMonth = has(
      "monthly|months?|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?",
    );
    const byCountry = has("country|countries|mexico|india|vietnam");
    const byCategory = has("categor(?:y|ies)|apparel|electronics");
    const dashboard = has("dashboard");
    const multiple =
      has("(?:two|2|separate) (?:\\w+ )?(?:charts|widgets|graphs|plots)") ||
      has(
        "(?:chart|widget|graph|plot) .*?(?:another|second) (?:\\w+ )?(?:chart|widget|graph|plot)",
      );
    const separate =
      multiple || has("separate|separately|one (?:chart|widget) (?:each|per)");
    if (plans.length < 2 && multiple)
      throw Error(
        "Return all requested charts together in one widgets array, each with its own filters.",
      );
    if (
      spending &&
      !dashboard &&
      [byMonth, byCountry, byCategory].filter(Boolean).length > 1 &&
      !separate
    )
      throw Error(
        "Spend is available separately by month, country and category. There’s no combined breakdown. Try separate charts.",
      );
    if (
      has("workouts?|yoga|cardio|strength") &&
      has("duration|calories|minutes?|hours?|distance|heart rate")
    )
      throw Error(
        "The workout sample contains counts by day and category only. Duration, calories and distance aren’t recorded.",
      );
    if (
      has("overdue|open orders|on[ -]time delivery") &&
      byMonth &&
      !spending &&
      !dashboard
    )
      throw Error(
        "The supplier watchlist is a snapshot. It has no monthly history.",
      );
    const matches = (field, labels, split = false) => {
      const expected = new Set(labels.map(lower));
      const covered = new Set();
      for (const p of plans) {
        const cond = p.where?.[field];
        if (!cond) continue;
        const tests = filters(source(p.source), { [field]: cond });
        const actual = distinct(source(p.source), field)
          .filter((v) => tests[0]({ [field]: v }))
          .map(lower);
        if (actual.some((v) => !expected.has(v))) continue;
        if (split && actual.length !== 1) continue;
        for (const v of actual) covered.add(v);
      }
      return covered.size === expected.size;
    };
    if (
      has("weekends?|weekdays?") &&
      !has("vs|versus|compare|by weekday") &&
      !matches("day", has("weekends?") ? days.slice(5) : days.slice(0, 5))
    )
      throw Error("The query omitted the requested days of the week.");
    const dimensions = new Map();
    for (const s of Object.values(sources))
      for (const k of s.dimensions) {
        if (!dimensions.has(k)) dimensions.set(k, new Set());
        for (const v of distinct(s, k)) dimensions.get(k).add(v);
      }
    for (const [k, values] of dimensions) {
      const labels = [...values].filter(
        (v) =>
          has([lower(v), longNames[lower(v)]].filter(Boolean).join("|")) &&
          !(v === "Home" && has("atlas home")),
      );
      const split = multiple && labels.length === plans.length && !dashboard;
      if (
        labels.length &&
        !matches(k, labels, split) &&
        !has("highlight|compare|except|exclude|vs|versus")
      )
        throw Error(
          "The query omitted the requested " +
            k +
            " filter for " +
            labels.join(", ") +
            ".",
        );
      const dim = k === "country" ? "countr(?:y|ies)" : k;
      if (
        has("(?:by|per|each|across) (?:the )?" + dim) &&
        !plans.some((p) => list(p.group).includes(k))
      )
        throw Error("The query omitted the requested grouping by " + k + ".");
    }
    if (
      has("heat ?map") &&
      !plans.some((p) => p.view === "heatmap" || p.mark === "rect")
    )
      warn("The plan omitted the requested heatmap.");
    if (
      has("clustered|grouped bars?") &&
      !plans.some((p) => p.view === "grouped")
    )
      warn("Use view grouped for clustered bars. Choose two dimensions.");
    if (
      has("scatter(?: ?plot)?") &&
      !plans.some(
        (p) => p.view === "scatter" || ["point", "circle"].includes(p.mark),
      )
    )
      warn("Use a scatter plot with value and second.");
    if (has("histogram") && !plans.some((p) => p.view === "histogram"))
      warn("Use view histogram and group by the observation dimension.");
    if (
      has("overdue") &&
      has("rate|percentage|percent|fraction|proportion") &&
      !plans.some((p) =>
        /pct\(overdue,open_orders\)|100\*sum\(overdue\)\/sum\(open_orders\)/i.test(
          String(p.value).replace(/\s/g, ""),
        ),
      )
    )
      throw Error("The overdue rate must use overdue divided by open orders.");
    const rank = q.match(/\b(top|bottom)\s+(\d+|one|two|three|four|five)\b/);
    if (rank) {
      const n =
        Number(rank[2]) ||
        ["", "one", "two", "three", "four", "five"].indexOf(rank[2]);
      if (
        !plans.some(
          (p) =>
            p.limit === n && p.sort === (rank[1] === "top" ? "desc" : "asc"),
        )
      )
        throw Error(
          "Use the requested " +
            rank[1] +
            " " +
            n +
            " with a matching sort and limit.",
        );
    }
    const threshold = q.match(
      /\b(below|under|above|over|at least|at most|less than|more than|greater than)\s+(\d+(?:\.\d+)?)\s*%?/,
    );
    if (threshold) {
      const op =
        { "at least": ">=", "at most": "<=" }[threshold[1]] ||
        (/below|under|less/.test(threshold[1]) ? "<" : ">");
      if (
        !plans.some((p) =>
          Object.values(p.where || {}).some(
            (v) => String(v).replace(/[\s%]/g, "") === op + threshold[2],
          ),
        )
      )
        throw Error(
          "The plan omitted the numeric filter " + op + threshold[2] + ".",
        );
    }
    if (
      has("spend|spending|spent") &&
      has("suppliers?") &&
      !dashboard &&
      plans.every((p) => p.source !== "watchlist")
    )
      throw Error(
        "No spend by supplier is available. The watchlist covers orders and delivery.",
      );
  }
  return {
    listDatasets,
    describeDataset,
    sampleData,
    queryData,
    widget,
    verifyRequest,
    encoding,
    display,
    views,
    marks,
    resolveLabel,
  };
}
