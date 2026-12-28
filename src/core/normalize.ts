function normalize(s): Dashboard {
  if (
    !s ||
    !Array.isArray(s.widgets) ||
    s.widgets.length > widgetLimit ||
    !s.widgets.length
  )
    throw Error("Expected 1–" + widgetLimit + " widgets");
  const str = (x) => String(x ?? "").slice(0, 160),
    list = (a) => (Array.isArray(a) ? a.slice(0, 20) : []);
  return {
    title: str(s.title) || "My dashboard",
    widgets: s.widgets
      .map((w) => {
        let type =
          { metric: "kpi", pie: "donut", chart: "bar", text: "note" }[w.type] ||
          w.type;
        let a: Widget = {
          type,
          title: str(w.title) || "Untitled",
          width: gridWidths.includes(+w.width)
            ? +w.width
            : type === "kpi"
              ? 4
              : type === "table"
                ? 12
                : 6,
        };
        if (w.style)
          a.style = Object.fromEntries(
            Object.entries(w.style as Record<string, string>).filter(
              ([key, value]) => validStyle(type, key, value),
            ),
          );
        if (w.query) {
          const rebuilt = analytics.widget({
            ...w.query,
            title: a.title,
            width: a.width,
            view: type === "vega" ? w.query.view : type,
          });
          if (a.style) rebuilt.style = a.style;
          return rebuilt;
        }
        let v = list(w.values).map(Number),
          l = list(w.labels).map(str);
        if (!v.every(Number.isFinite))
          throw Error("Expected numeric chart values");
        if (type === "grouped")
          return { ...a, by: w.by === "category" ? "category" : "day" };
        if (type === "kpi" && w.value != null)
          return { ...a, value: str(w.value), note: str(w.note), values: v };
        if (type === "note") return { ...a, note: str(w.note || w.value) };
        if (
          type === "table" &&
          l.length &&
          Array.isArray(w.rows) &&
          w.rows.every(Array.isArray)
        )
          return {
            ...a,
            labels: l,
            rows: list(w.rows).map((r) => l.map((_, i) => str(r[i]))),
          };
        if (
          ["bar", "line", "donut"].includes(type) &&
          v.length &&
          v.length === l.length
        ) {
          if (type === "donut" && (v.some((n) => n < 0) || !v.some(Boolean)))
            throw Error("Invalid donut values");
          return { ...a, labels: l, values: v };
        }
        throw Error("Invalid " + str(type) + " widget");
      })
      .map((widget, i) => {
        const saved = s.widgets[i];
        if (saved.options) widget = configureOptions(widget, saved.options);
        if (saved.component)
          widget = {
            ...widget,
            component: validateComponent(widget, saved.component),
          };
        else if (saved.composition)
          widget = {
            ...widget,
            composition: validatePlan(widget, saved.composition),
          };
        return widget;
      }),
  };
}
