const textField = { type: "string" };
const targetField = {
  description: 'Widget ID, IDs, "all" or "charts"',
  anyOf: [
    { type: "integer" },
    textField,
    { type: "array", items: { type: "integer" } },
  ],
};
const patchFields: Record<string, object> = Object.fromEntries(
  [
    "background",
    "font",
    "size",
    "palette",
    "color",
    "title",
    "view",
    ...Object.keys(optionsCatalog),
    "radius",
    "padding",
  ].map((k) => [k, textField]),
);
patchFields.width = { anyOf: [{ type: "integer" }, textField] };
function tool(name, description, fields, required = Object.keys(fields)) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: {
        type: "object",
        properties: fields,
        required,
        additionalProperties: false,
      },
    },
  };
}
const nativeTools = [
  tool("getWidgets", "List widget IDs, titles and types", {}),
  tool(
    "getProperties",
    "Read selected fields before deciding. Data is read-only.",
    { targets: targetField, fields: { type: "array", items: textField } },
    ["targets"],
  ),
  tool(
    "setProperties",
    "Apply one or more properties. Use @ID.property for copies.",
    {
      targets: targetField,
      properties: {
        type: "object",
        properties: patchFields,
        additionalProperties: false,
      },
    },
  ),
  tool(
    "designComponent",
    "Design an interactive component on a bar, line or donut using existing data",
    {
      id: { type: "integer" },
      controls: {
        type: "array",
        items: { type: "string", enum: componentChoices.controls },
      },
    },
    ["id"],
  ),
  tool(
    "composeWidget",
    "Layout for a custom arrangement inside a single bar, line or donut. Keeps the data.",
    { id: { type: "integer" } },
  ),
  tool("addWidget", "Add a local chart", {
    type: textField,
    metric: textField,
    by: textField,
  }),
  tool("removeWidgets", "Remove specified widgets", { targets: targetField }),
  tool("updateChart", "Change chart type", {
    id: { type: "integer" },
    type: textField,
  }),
  tool("replaceWidget", "Replace with local chart", {
    id: { type: "integer" },
    type: textField,
    metric: textField,
    by: textField,
  }),
  tool(
    "moveWidget",
    "Move to one-based position",
    {
      id: { type: "integer" },
      position: { type: "integer" },
      width: { type: "integer" },
    },
    ["id", "position"],
  ),
  tool("dashboard", "Open a requested template", {
    name: { enum: ["fitness", "sourcing"], type: "string" },
  }),
];
function nativeCommand(call) {
  const name = call.function.name,
    args = JSON.parse(call.function.arguments);
  const spec = nativeTools.find((t) => t.function.name === name)?.function
    .parameters;
  if (
    !spec ||
    !args ||
    Array.isArray(args) ||
    typeof args !== "object" ||
    spec.required.some((k) => !Object.hasOwn(args, k)) ||
    Object.keys(args).some((k) => !Object.hasOwn(spec.properties, k))
  )
    throw Error("Invalid tool arguments.");
  const { targets, fields, properties: p, id, type, metric, by } = args;
  switch (name) {
    case "getWidgets":
      return ["list"];
    case "designComponent":
      return ["component", id, ...(args.controls || [])];
    case "composeWidget":
      return ["compose", id];
    case "getProperties":
      if (fields !== undefined && !Array.isArray(fields))
        throw Error("Expected a field list.");
      return ["get", targets, ...(fields || [])];
    case "setProperties":
      if (!p || typeof p !== "object" || Array.isArray(p))
        throw Error("Invalid properties.");
      return ["set", targets, ...Object.entries(p).flat()];
    case "addWidget":
      return ["add", type, metric, by];
    case "removeWidgets":
      return ["remove", targets];
    case "updateChart":
      return ["update", id, type];
    case "replaceWidget":
      return ["replace", id, type, metric, by];
    case "moveWidget":
      return [
        "move",
        id,
        args.position,
        ...(args.width === undefined ? [] : [args.width]),
      ];
    case "dashboard":
      return ["dashboard", args.name];
    default:
      throw Error("Unknown widget tool.");
  }
}
function targetIds(target) {
  const ids = state.widgets.map((_, i) => i + 1);
  if (target === "all") return ids;
  if (target === "charts")
    return ids.filter((id) =>
      ["bar", "line", "grouped", "donut", "vega"].includes(
        state.widgets[id - 1].type,
      ),
    );
  const selected = Array.isArray(target)
    ? target
    : typeof target === "string" && /^\d+(,\s*\d+)*$/.test(target)
      ? target.split(",").map(Number)
      : [target];
  if (
    !selected.length ||
    new Set(selected).size !== selected.length ||
    selected.some((id) => !ids.includes(id))
  )
    throw Error("Unknown or duplicate widget ID.");
  return selected;
}
function describeWidget(id) {
  const w = state.widgets[id - 1];
  if (!w) throw Error("Missing reference widget.");
  const { title, type, width, style, options, composition, ...data } = w;
  if (type === "grouped") Object.assign(data, { days, groups: workoutGroups });
  const fields: Record<string, string | number> = {
    id,
    title,
    type,
    width,
    radius: "default",
    padding: "default",
    background: "default",
    font: "default",
    size: "default",
  };
  if (properties[type].palette)
    Object.assign(fields, {
      palette: "default",
      color:
        type === "kpi" && !style?.palette
          ? colors[(id - 1) % 3]
          : chartColors(w)[0],
    });
  Object.assign(fields, style);
  fields.backgroundHex = backgroundHex(fields.background);
  const schema = capabilities(w);
  if (simpleChart(w))
    schema.layout.view = ["standard", "composeWidget", "designComponent"];
  const settings = currentOptions(w);
  const result = {
    ...fields,
    ...data,
    data,
    style: style || {},
    settings,
    ...settings,
    position: id,
    sourceUnit: unitOf(w) || null,
    view: w.component
      ? "component"
      : composition
        ? "custom"
        : w.query?.view || "standard",
    composition: composition || null,
    schema,
  };
  // A known setting may become applicable after a dataset change.
  for (const key of Object.keys(optionsCatalog))
    if (!Object.hasOwn(result, key)) result[key] = null;
  for (const [group, rules] of Object.entries(schema)) {
    const selected = Object.fromEntries(
      Object.keys(rules).map((k) => [k, result[k]]),
    );
    result[group] = group === "data" ? { ...data, ...selected } : selected;
  }
  return result;
}
function readFields(target, fields) {
  if (fields.some((k) => typeof k !== "string")) throw Error("Invalid field.");
  const result = {};
  for (const id of targetIds(target)) {
    const w = describeWidget(id);
    const keys = fields.length
      ? fields
      : Object.keys(w).filter((k) => !Object.hasOwn(optionGroups, k));
    const missing = keys.filter((k) => !Object.hasOwn(w, k));
    if (missing.length === keys.length)
      throw Error(
        "Unavailable fields on widget " +
          id +
          ": " +
          missing.join(", ") +
          ". Read schema or data.",
      );
    result[id] = Object.fromEntries(
      keys.filter((k) => Object.hasOwn(w, k)).map((k) => [k, w[k]]),
    );
    if (missing.length) result[id].unavailable = missing;
  }
  if (JSON.stringify(result).length > 12000)
    throw Error("Select fewer fields or widgets.");
  return result;
}
function executeTool(op, q, reads = [], warn: Warn = () => {}) {
  if (!Array.isArray(op)) throw Error("Invalid tool command.");
  const [action, target, ...rest] = op;
  if (action === "list" && op.length === 1)
    return { result: state.widgets.map((w, i) => [i + 1, w.title, w.type]) };
  if (action === "get") return { result: readFields(target, rest) };
  if (action === "compose" || action === "component") {
    const ids = targetIds(target),
      [id] = ids;
    const w = state.widgets[id - 1];
    if (
      (action === "compose" && rest.length) ||
      ids.length !== 1 ||
      !w ||
      !simpleChart(w) ||
      [...q.matchAll(/\bwidget\s*#?\s*(\d+)/gi)].some((m) => +m[1] !== id)
    )
      throw Error("Choose one bar, line or donut widget for a custom layout.");
    const controls = rest.flat();
    if (
      controls.some((c) => !componentChoices.controls.includes(c)) ||
      new Set(controls).size !== controls.length
    )
      throw Error("Use distinct controls from search, minimum, sort, select.");
    return { compose: id, interactive: action === "component", controls };
  }
  if (action === "clarify")
    throw Error("Please specify the widget and a supported change.");
  if (!["set", "style", "remove"].includes(action)) {
    const id =
      ["resize", "move", "update", "replace"].includes(action) &&
      typeof target === "string" &&
      /^\d+$/.test(target)
        ? Number(target)
        : target;
    return { next: editDashboard([action, id, ...rest], q) };
  }
  const ids = targetIds(target);
  if (!ids.length) throw Error("No matching widgets.");
  const numbers = [
    ...q.matchAll(/\b(?:widget|chart|graph)\s*#?\s*(\d+)/gi),
  ].map((m) => Number(m[1]));
  const requestedList = q.match(
    /\bwidgets\s+((?:#?\d+\s*(?:,\s*(?:and\s+)?|and\s+))+#?\d+)/i,
  );
  if (requestedList) {
    const requested = requestedList[1].match(/\d+/g).map(Number);
    if (
      requested.length !== ids.length ||
      requested.some((id) => !ids.includes(id))
    )
      throw Error("The returned IDs don't match the requested widgets.");
  }
  if (action === "remove") {
    const broad =
      /\b(all|every|each|both|rest|others|across|widgets|charts|those)\b/i.test(
        q,
      );
    if (ids.length > 1 && !broad && numbers.length < 2)
      throw Error("Please confirm which widgets to remove.");
    if (
      rest.length ||
      ids.length === state.widgets.length ||
      !/\b(remove|delete|drop|hide|discard|get rid of|take out)\b/i.test(q)
    )
      throw Error("Specify widgets to remove and keep at least one.");
    if (numbers.some((n) => !ids.includes(n)))
      throw Error("Removal target mismatch.");
    return {
      next: {
        ...state,
        widgets: state.widgets.filter((_, i) => !ids.includes(i + 1)),
      },
    };
  }
  const sources = new Set();
  const resolved = rest.map((v, i) => {
    if (i % 2 === 0) return v;
    if (
      ["precision", "radius", "padding"].includes(rest[i - 1]) &&
      Number.isInteger(v)
    )
      return String(v);
    if (typeof v !== "string") return v;
    if (rest[i - 1] === "width" && /^\d+$/.test(v)) return Number(v);
    const ref = v.match(/^@(\d+)\.([a-z]+)$/i);
    if (!ref) return v;
    const source = Number(ref[1]),
      key = ref[2];
    if (key !== rest[i - 1] || !Object.hasOwn(patchFields, key))
      throw Error("Invalid property reference.");
    sources.add(source);
    return readFields(source, [key])[source][key];
  });
  const copy = /\b(same|copy|match|like|from)\b/i.test(q);
  // A previous read can supply a literal value instead of @id.property.
  if (rest.length === 2) {
    for (const read of reads)
      for (const [id, fields] of Object.entries(read)) {
        if (
          Object.hasOwn(fields as object, rest[0]) &&
          fields[rest[0]] === resolved[1]
        )
          sources.add(Number(id));
      }
  }
  // The model selects the scope of reversible edits. Check explicit
  // numeric targets separately from references used to copy properties.
  const explicitTargets = numbers.filter((n) => !sources.has(n));
  if (
    explicitTargets.some((n) => !ids.includes(n)) ||
    (explicitTargets.length &&
      !requestedList &&
      ids.some((id) => !explicitTargets.includes(id)))
  )
    throw Error("Widget ID mismatch.");
  if (
    copy &&
    /\bbackgrounds?\b/i.test(q) &&
    /\b(all|every|rest|other)\b/i.test(q)
  ) {
    const quoted = q.match(/["“]([^"”]+)["”]/)?.[1]?.toLowerCase();
    const matches = quoted
      ? state.widgets.flatMap((w, i) =>
          w.title.toLowerCase().includes(quoted) ? [i + 1] : [],
        )
      : numbers;
    if (matches.length > 1 || (quoted && !matches.length))
      throw Error("Identify the source by widget number.");
    if (
      !sources.size ||
      (matches.length && !sources.has(matches[0])) ||
      resolved[0] !== "background"
    )
      throw Error(
        "Could not verify the source background. Specify the source widget number.",
      );
  }
  if (ids.length > 1 && /\b(except|excluding)\b/i.test(q) && target === "all")
    throw Error("Explicit exclusions need a list of IDs.");
  if (rest.length < 2 || rest.length % 2)
    throw Error("Expected complete property pairs.");
  if (
    /\bunits?\b/i.test(q) &&
    !/\b(rename|title)\b/i.test(q) &&
    resolved.includes("title") &&
    !resolved.includes("unit")
  )
    throw Error(
      "The model tried to rename the chart. Ask to show units on each value.",
    );
  const widgets = state.widgets.slice();
  for (const id of ids) {
    if (rest.length === 2 && rest[1] === "@" + id + "." + rest[0]) continue;
    widgets[id - 1] = editDashboard(
      ["set", id, ...resolved],
      q,
      true,
      warn,
    ).widgets[id - 1];
  }
  return { next: { ...state, widgets }, resolved: ["set", ids, ...resolved] };
}
// Limit the decision call to complete, reversible edits drawn from the current dashboard.
// Multi-step requests stay on the regular tool loop.
