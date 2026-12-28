function editDashboard(op, q, validatedTargets = false, warn: Warn = () => {}) {
  const invalid = () => {
    throw Error(
      "Couldn't identify a supported edit. Specify one widget and its changes.",
    );
  };
  if (
    !Array.isArray(op) ||
    !op.every((x) => typeof x === "string" || Number.isInteger(x))
  )
    invalid();
  const [action, id, arg] = op;
  const widgets = state.widgets.slice();
  const width = (n) => (gridWidths.includes(n) ? n : invalid());
  const explicit = q.match(/\bwidget\s*#?\s*(\d+)/i);
  if (!validatedTargets && explicit && Number(explicit[1]) !== id) invalid();
  if (action === "dashboard" && op.length === 2 && /dashboard/i.test(q)) {
    if (id === "sourcing" && /sourcing/i.test(q)) return initial;
    if (id !== "fitness" || !/fitness/i.test(q)) invalid();
    return {
      title: "Fitness overview",
      widgets: [
        makeChart("line", "workouts", "day"),
        makeChart("donut", "workouts", "category"),
        makeChart("grouped", "workouts", "day"),
      ],
    };
  }
  if (action === "add" && op.length === 4) {
    if (widgets.length >= widgetLimit)
      throw Error("Remove a widget before adding another.");
    widgets.push(makeChart(op[1], op[2], op[3]));
  } else {
    if (!Number.isInteger(id) || id < 1 || id > widgets.length) invalid();
    const w = widgets[id - 1];
    if (action === "style" || action === "set") {
      // Validate the whole patch before publishing one dashboard snapshot.
      if (op.length < 4 || op.length % 2) invalid();
      const patch = new Map();
      for (let i = 2; i < op.length; i += 2) {
        const key = op[i],
          value = op[i + 1];
        if (typeof key !== "string" || patch.has(key)) invalid();
        if (key === "width") patch.set(key, width(value));
        else if (typeof value === "string") patch.set(key, value.trim());
        else invalid();
      }
      if (
        /\brename\b/i.test(q) &&
        (!patch.has("title") || patch.get("title") === w.title)
      )
        warn("The new title was missing. Include a new name for the widget.");
      if (
        /\b(change|switch|update) (the )?colou?rs?\b/i.test(q) &&
        !patch.has("palette") &&
        !patch.has("color") &&
        !patch.has("background")
      )
        warn("The edit omitted the color change. Try specifying a palette.");
      const settings = {};
      for (const [key, value] of patch) {
        if (!Object.hasOwn(optionsCatalog, key)) continue;
        settings[key] = value;
        patch.delete(key);
      }
      let draft = Object.keys(settings).length
        ? configureOptions(w, settings)
        : w;
      if (patch.has("view")) {
        if (patch.get("view") !== "standard") invalid();
        draft = { ...draft };
        delete draft.composition;
        delete draft.component;
        patch.delete("view");
      }
      // Apply the palette first because it clears any previous accent.
      if (patch.has("palette")) {
        const names = Object.keys(palettes);
        const next =
          names[
            (names.indexOf(w.style?.palette || "default") + 1) % names.length
          ];
        const value = patch.get("palette").toLowerCase();
        const cycle = value === "next";
        draft = setStyle(draft, "palette", cycle ? next : value);
        patch.delete("palette");
      }
      for (const [key, value] of patch) {
        if (key === "title") {
          if (!value || value.length > 160 || value.includes("<|"))
            throw Error(
              "Use a title of 1–160 characters without model control tokens.",
            );
          draft = { ...draft, title: value };
        } else if (key === "width") draft = { ...draft, width: value };
        else draft = setStyle(draft, key, value.toLowerCase());
      }
      widgets[id - 1] = draft;
    } else if (
      action === "remove" &&
      op.length === 2 &&
      widgets.length > 1 &&
      /\b(remove|delete|drop|hide|discard|get rid of|take out)\b/i.test(q)
    )
      widgets.splice(id - 1, 1);
    else if (action === "resize" && op.length === 3)
      widgets[id - 1] = { ...w, width: width(arg) };
    else if (
      action === "move" &&
      [3, 4].includes(op.length) &&
      Number.isInteger(arg) &&
      arg >= 1 &&
      arg <= widgets.length
    ) {
      widgets.splice(id - 1, 1);
      widgets.splice(
        arg - 1,
        0,
        op.length === 4 ? { ...w, width: width(op[3]) } : w,
      );
    } else if (
      action === "replace" &&
      op.length === 5 &&
      /replace|swap|instead/i.test(q)
    )
      widgets[id - 1] = { ...makeChart(op[2], op[3], op[4]), width: w.width };
    else if (action === "update" && op.length === 3) {
      if (w.type === "grouped")
        widgets[id - 1] = {
          ...makeChart(arg, "workouts", w.by || "day"),
          width: w.width,
          style: w.style,
        };
      else if (arg === "grouped" && !w.query && /workout/i.test(w.title))
        widgets[id - 1] = {
          ...makeChart(arg, "workouts", "day"),
          style: w.style,
        };
      else {
        const types = ["line", "bar", "donut"];
        if (!types.includes(w.type) || !types.includes(arg)) invalid();
        widgets[id - 1] = normalize({
          widgets: [
            { ...w, type: arg, composition: undefined, component: undefined },
          ],
        }).widgets[0];
      }
    } else invalid();
  }
  return { ...state, widgets };
}
// Both wire formats produce the same commands. Resolve references against
// the original dashboard, then publish one snapshot only after validation.
