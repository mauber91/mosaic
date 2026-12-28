function measureTitle({ label, unit }) {
  return (
    label +
    (unit && !label.toLowerCase().endsWith(unit) ? " (" + unit + ")" : "")
  );
}

// Model output can select fields and graphical marks. Only Mosaic constructs
// Vega-Lite specifications, with inline computed rows and no external resources.
const vegaImages = new WeakMap();
async function renderVega(w) {
  const { rows, metrics, groups } = w.result;
  const { mark, channels } = analytics.encoding(w.query, w.result);
  const dark = darkBackground(backgroundHex(w.style?.background));
  const ink = dark ? "#f3f4ff" : "#34364c";
  const palette = chartColors(w);
  const fieldDef = (field) => {
    if (groups.includes(field))
      return {
        field,
        type: "nominal",
        sort: null,
        title: analytics.display(field),
      };
    const m = metrics[field === "value" ? 0 : 1];
    return {
      field,
      type: "quantitative",
      title: measureTitle(m),
      format: ".4~g",
    };
  };
  const encoding: Record<string, any> = {};
  for (const [channel, field] of Object.entries(channels))
    if (field) {
      const def: Record<string, unknown> = fieldDef(field);
      if (channel === "color")
        def.scale = {
          range: groups.includes(field)
            ? palette
            : [dark ? "#38425b" : "#edeafa", palette[0]],
        };
      if (channel === "x" && groups.includes(field))
        def.axis = { labelAngle: 0, labelLimit: 72 };
      encoding[channel] = def;
    }
  if (w.query.highlight) {
    const limit = Math[w.query.highlight](...rows.map((r) => r.value));
    const test = { field: "value", equal: limit };
    encoding.stroke = {
      condition: { test, value: dark ? "#fff" : "#191a34" },
      value: "transparent",
    };
    encoding.strokeWidth = { condition: { test, value: 3 }, value: 0 };
  }
  const narrow = window.innerWidth < 650 || w.width < 6;
  const spec: Record<string, any> = {
    background: null,
    width: narrow ? 280 : w.width >= 9 ? 760 : 410,
    height: mark === "rect" ? (channels.y ? 146 : 70) : 208,
    data: { values: rows },
    mark: {
      type: mark,
      ...(w.query.interpolate ? { interpolate: w.query.interpolate } : {}),
      color: palette[0],
      filled: true,
      ...(mark === "rect"
        ? {
            cornerRadius: 4,
            stroke: backgroundHex(w.style?.background),
            strokeWidth: 2,
          }
        : {}),
      ...(mark === "circle" || mark === "point" ? { size: 140 } : {}),
      ...(mark === "line" ? { point: true } : {}),
    },
    encoding,
    config: {
      font: "system-ui",
      view: { stroke: null },
      axis: {
        labelColor: ink,
        titleColor: ink,
        domain: false,
        ticks: false,
        tickCount: narrow ? 5 : 9,
        labelPadding: 8,
        gridColor: dark ? "#49546b" : "#ebeaf2",
        titlePadding: 10,
      },
      legend: {
        orient: "bottom",
        labelColor: ink,
        titleColor: ink,
        gradientLength: 140,
      },
    },
  };
  if (w.options?.tooltips !== "off")
    encoding.tooltip = Object.keys(rows[0]).map(fieldDef);
  if (w.query.view === "heatmap" && channels.color === "value") {
    const low = Math.min(...rows.map((r) => r.value)),
      high = Math.max(...rows.map((r) => r.value));
    const scale = encoding.color.scale;
    if (high > low) scale.domain = [low, high];
    const [start, end] = scale.range.map((hex) =>
      hex
        .slice(1)
        .match(/../g)
        .map((c) => parseInt(c, 16)),
    );
    spec.data.values = rows.map((r) => {
      const t = high > low ? (r.value - low) / (high - low) : 0.5;
      const tone =
        "#" +
        start
          .map((v, i) =>
            Math.round(v + (end[i] - v) * t)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("");
      return {
        ...r,
        caption: formatValue(w, r.value),
        ink: darkBackground(tone) ? "#ffffff" : "#16172b",
      };
    });
    const width = spec.width / new Set(rows.map((r) => r[channels.x])).size;
    if (spec.data.values.every((r) => r.caption.length * 7 + 6 < width)) {
      spec.layer = [
        { mark: spec.mark, encoding },
        {
          mark: { type: "text", fontWeight: 600, fontSize: 12, aria: false },
          encoding: {
            x: encoding.x,
            ...(encoding.y ? { y: encoding.y } : {}),
            text: { field: "caption", type: "nominal" },
            fill: { field: "ink", type: "nominal", scale: null },
          },
        },
      ];
      delete spec.mark;
      delete spec.encoding;
    }
  }
  if (w.query.view === "histogram") {
    encoding.x.bin = { maxbins: 10 };
    encoding.y = {
      aggregate: "count",
      type: "quantitative",
      title: "Count",
      axis: { tickMinStep: 1 },
    };
    if (encoding.tooltip) encoding.tooltip = [encoding.x, encoding.y];
  }
  if (w.query.view === "layered") {
    const title =
      metrics[0].label + " (bars) · " + metrics[1].label + " (line)";
    spec.layer = [
      { mark: { type: "bar", color: palette[0], opacity: 0.75 } },
      {
        mark: { type: "line", point: true, color: palette[1] },
        encoding: { y: { ...fieldDef("second"), title } },
      },
    ];
    encoding.y.title = title;
    delete spec.mark;
  }
  const host = document.createElement("div");
  const compiled = vegaLite.compile(spec).spec;
  const view = new vega.View(vega.parse(compiled), {
    renderer: "svg",
  }).initialize(host);
  try {
    await view.runAsync();
    const svg = host.querySelector("svg");
    if (!svg?.querySelector(".role-mark path"))
      throw Error("Could not render this visualization.");
    if (w.options?.tooltips !== "off")
      for (const node of svg.querySelectorAll(".role-mark [aria-label]")) {
        const title = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "title",
        );
        title.textContent = node.getAttribute("aria-label");
        node.append(title);
        node.setAttribute("tabindex", "0");
      }
    // Serialize a static SVG to match the existing Mosaic widget lifecycle.
    vegaImages.set(
      w,
      '<div class="vega-plot">' +
        svg.outerHTML +
        (w.options?.tooltips === "off"
          ? ""
          : '<output aria-live="polite">Tap a mark to inspect its values</output>') +
        "</div>",
    );
  } finally {
    view.finalize();
  }
}
