function plot(v, l, id, c, w?: Widget) {
  if (v.length < 2) return "";
  let lo = Math.min(...v, l ? 0 : Infinity),
    hi = Math.max(...v, l ? 0 : -Infinity);
  if (hi === lo) hi++;
  let y = (n) => 100 - ((n - lo) * 100) / (hi - lo),
    pts = v.map((n, i) => [(i * 300) / (v.length - 1), y(n)]);
  let path = "M" + pts.join(" L"),
    svg =
      '<svg preserveAspectRatio="none" viewBox="0 0 300 100" class="' +
      (l ? "plot" : "spark") +
      '"><defs><linearGradient id="g' +
      id +
      '" x2="0" y2="1"><stop stop-color="' +
      c +
      '" stop-opacity=".24"/><stop offset="1" stop-color="' +
      c +
      '" stop-opacity=".01"/></linearGradient></defs>';
  if (l)
    for (let j = 0; j < 5; j++)
      svg +=
        '<path d="M0 ' +
        j * 25 +
        'h300" stroke="#e6e8f0" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>';
  svg +=
    '<path d="' +
    path +
    ' L300 100H0Z" fill="url(#g' +
    id +
    ')"/><path d="' +
    path +
    '" fill="none" stroke="' +
    c +
    '" stroke-linejoin="round" stroke-width="3" vector-effect="non-scaling-stroke"/>';
  if (l)
    pts.forEach(
      ([x, y], i) =>
        (svg +=
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="2" fill="' +
          c +
          '" stroke="white" stroke-width="1">' +
          (w.options?.tooltips === "off"
            ? ""
            : "<title>" +
              esc(l[i]) +
              " · " +
              formatValue(w, v[i]) +
              "</title>") +
          "</circle>"),
    );
  svg += "</svg>";
  if (!l) return svg;
  const ticks = Array.from({ length: 5 }, (_, j) =>
    formatValue(w, Number((hi - (j * (hi - lo)) / 4).toPrecision(5))),
  );
  const space = Math.max(44, 12 + Math.max(...ticks.map((x) => x.length)) * 7);
  return (
    '<div class="graph formatted" style="--tick-space:' +
    space +
    'px"><div class=ticks>' +
    ticks.map((x) => "<span>" + x + "</span>").join("") +
    "</div>" +
    svg +
    "<div class=labels>" +
    l
      .map((s, i) =>
        i % Math.ceil(l.length / 7) ? "" : "<span>" + esc(s) + "</span>",
      )
      .join("") +
    "</div></div>"
  );
}
function content(w, i, gradient) {
  w = project(w);
  if (w.component) return componentFrame(w);
  if (w.type === "vega")
    return (
      vegaImages.get(w) || '<div class="vega-pending">Drawing chart…</div>'
    );
  if (w.query && w.type === "kpi")
    return (
      '<div class="query-kpi"><b class="value">' +
      formatValue(w, w.value) +
      "</b><small>" +
      esc(w.note) +
      "</small></div>"
    );
  if (w.composition) return renderPlan(w);
  let { values: v, labels: l, type: t } = w;
  const colors = chartColors(w);
  const fmt = (n) => formatValue(w, n);
  const tip = (j) =>
    w.options?.tooltips === "off"
      ? ""
      : ' title="' + esc(l[j]) + " · " + fmt(v[j]) + '"';
  if (t === "kpi")
    return (
      "<div class=row><div><b class=value>" +
      esc(formatCell(w.value, units[sourceOf(w)], w.options)) +
      "</b>" +
      (w.note
        ? '<span class="tag ' +
          (/^[−-]/.test(w.note) ? "down" : "up") +
          '">' +
          esc(w.note) +
          "</span>"
        : "") +
      "</div>" +
      plot(
        v,
        null,
        gradient,
        w.style?.color || w.style?.palette ? colors[0] : colors[i % 3],
      ) +
      "</div>"
    );
  if (t === "grouped") return groupedBars(w, colors);
  if (t === "note") return "<p>" + esc(w.note) + "</p>";
  if (t === "table")
    return (
      "<div class=scroll><table><tr>" +
      l.map((x) => "<th>" + esc(x) + "</th>").join("") +
      "</tr>" +
      w.rows
        .map(
          (r) =>
            "<tr>" +
            r
              .map(
                (x, j) =>
                  "<td>" +
                  esc(
                    w.query && typeof x === "number"
                      ? formatValue(
                          w,
                          x,
                          w.result.metrics[j - w.result.groups.length].unit,
                        )
                      : formatCell(
                          x,
                          /^(open orders|overdue)$/i.test(l[j])
                            ? "orders"
                            : null,
                          w.options,
                        ),
                  ) +
                  "</td>",
              )
              .join("") +
            "</tr>",
        )
        .join("") +
      "</table></div>"
    );
  if (t === "line" && v.length > 1) return plot(v, l, gradient, colors[0], w);
  if (t === "donut") {
    let total = v.reduce((a, b) => a + b, 0),
      p = 0,
      parts = v.map(
        (n, j) =>
          colors[j % colors.length] +
          " " +
          p +
          "% " +
          (p += (100 * n) / total) +
          "%",
      );
    return (
      '<div class=donut><div class=ring style="background:conic-gradient(' +
      parts +
      ')"><div class="hole ' +
      (fmt(total).length > 6 ? "long-total" : "") +
      '">' +
      fmt(total) +
      "<small>Total</small></div></div><div class=legend>" +
      l
        .map(
          (x, j) =>
            "<div class=row" +
            tip(j) +
            '><i class=dot style="background:' +
            colors[j % colors.length] +
            '"></i>' +
            esc(x) +
            "<b class=push>" +
            fmt(v[j]) +
            "</b></div>",
        )
        .join("") +
      "</div></div>"
    );
  }
  return (
    "<br>" +
    l
      .map(
        (x, j) =>
          "<div class=row" +
          tip(j) +
          ">" +
          esc(x) +
          "<b class=push>" +
          fmt(v[j]) +
          "</b></div><div class=track" +
          tip(j) +
          '><i style="background:' +
          (w.query?.highlight && v[j] === Math[w.query.highlight](...v)
            ? colors[2] || colors[1]
            : w.style?.color ||
              (w.style?.palette
                ? colors[j % colors.length]
                : colors[v[j] < 0 ? 2 : 0])) +
          ";width:" +
          (Math.abs(v[j]) * 100) / (Math.max(...v.map(Math.abs)) || 1) +
          '%"></i></div>',
      )
      .join("")
  );
}
