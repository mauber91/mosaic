function formatCell(raw, unit, o: Record<string, string> = {}) {
  const parts = String(raw).match(/^(\$?)(-?\d[\d,]*(?:\.\d+)?)([KM%]?)$/);
  if (!parts) return raw;
  const [, symbol, number, suffix] = parts,
    n = Number(number.replaceAll(",", ""));
  if (!Number.isFinite(n)) return raw;
  const text = o.precision
    ? n.toLocaleString("en-US", {
        minimumFractionDigits: +o.precision,
        maximumFractionDigits: +o.precision,
        useGrouping: number.includes(","),
      })
    : number;
  if (o.unit === "none") return text + (suffix === "%" ? "" : suffix);
  return (
    (o.currency === "none" ? "" : symbol) +
    text +
    suffix +
    (unit === "orders" && o.unit === "auto"
      ? n === 1
        ? " order"
        : " orders"
      : "")
  );
}
function formatValue(
  w,
  n,
  unit = w.result?.metrics[0].unit ?? units[w.source],
) {
  const o = w.options || {};
  if (w.query && o.percentage !== "on") {
    const text = n.toLocaleString("en-US", {
      minimumFractionDigits: +o.precision || 0,
      maximumFractionDigits: +(o.precision ?? 2),
    });
    if (o.unit === "none") return text;
    if (unit?.startsWith("$"))
      return (o.currency === "none" ? "" : "$") + text + unit.slice(1);
    if (unit === "%") return text + "%";
    if (unit && (o.unit === "auto" || w.type === "kpi"))
      return text + " " + (n === 1 ? unit.slice(0, -1) : unit);
    return text;
  }
  const percent = o.percentage === "on";
  const digits =
    o.precision ?? (percent || o.aggregation === "average" ? "1" : undefined);
  const number = digits ? n.toFixed(+digits) : String(Number(n.toPrecision(6)));
  if (percent) return number + "%";
  if (
    unit?.startsWith("$") &&
    (o.currency === "USD" ||
      o.currency === "auto" ||
      (o.unit && o.unit !== "none"))
  )
    return (o.currency === "none" ? "" : "$") + number + unit.slice(1);
  if (unit === "%" && o.unit !== "none") return number + "%";
  if (o.unit && o.unit !== "none" && unit && !unit.startsWith("$"))
    return number + " " + (n === 1 ? unit.slice(0, -1) : unit);
  return number;
}
function groupedBars(w, colors) {
  const by = w.by;
  const labels = by === "category" ? workoutGroups.map((g) => g[0]) : days;
  const groups: typeof workoutGroups =
    by === "category"
      ? days.map((d, i) => [d, workoutGroups.map((g) => g[1][i])])
      : workoutGroups;
  const max = Math.max(...groups.flatMap((g) => w.indices.map((i) => g[1][i])));
  const formatted = (n) =>
    formatValue(w, w.options?.percentage === "on" ? (100 * n) / w.total : n);
  const cellWidth =
    10 +
    Math.max(...groups.flatMap((g) => g[1].map((n) => formatted(n).length))) *
      7;
  const gap =
    cellWidth > 34
      ? ' style="--bar-width:30px;--bar-gap:' + (cellWidth - 30) + 'px"'
      : "";
  return (
    '<div class="clusters"' +
    gap +
    ">" +
    w.indices
      .map(
        (i) =>
          '<div style="min-width:' +
          groups.length * cellWidth +
          'px"><div class="bars">' +
          groups
            .map(
              ([name, values], j) =>
                "<span " +
                (w.options?.tooltips === "off"
                  ? ""
                  : 'title="' +
                    labels[i] +
                    " · " +
                    name +
                    " · " +
                    formatted(values[i]) +
                    '"') +
                ' style="background:' +
                colors[j % colors.length] +
                ";height:" +
                (values[i] * 100) / max +
                '%"><small>' +
                formatted(values[i]) +
                "</small></span>",
            )
            .join("") +
          "</div>" +
          labels[i] +
          "</div>",
      )
      .join("") +
    '</div><div class="row">' +
    groups
      .map(
        ([name], i) =>
          '<i class="dot" style="background:' +
          colors[i % colors.length] +
          '"></i>' +
          name,
      )
      .join("") +
    "</div>"
  );
}
// The model chooses a presentation. The browser owns all values, markup and styles.
