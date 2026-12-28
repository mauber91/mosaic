function configure(i: number) {
  const s = structuredClone(state),
    a = s.widgets,
    w = a[i],
    o = $("options");
  o.innerHTML =
    "<label>Width<select id=size>" +
    gridWidths
      .map((n) => '<option value="' + n + '">' + n + " of 12 columns</option>")
      .join("") +
    "</select></label>";
  $("size").value = String(w.width);
  const titleInput = document.createElement("input");
  titleInput.maxLength = 160;
  titleInput.value = w.title;
  const label = document.createElement("label");
  label.append("Title", titleInput);
  o.prepend(label);
  const widthLabel = $("size").parentElement;
  const schema = capabilities(w),
    current = currentOptions(w),
    changes = {};
  const groups: Record<string, HTMLElement> = {};
  const names = {
    source: "Dataset",
    grouping: "Group by",
    filter: "Labels to include or !exclude",
    unit: "Value units",
    precision: "Decimal places",
    percentage: "Share of total",
    height: "Minimum height",
    spacing: "Padding",
    sort: "Sort order",
  };
  for (const [group, rules] of Object.entries(schema)) {
    if (!Object.keys(rules).length) continue;
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = group[0].toUpperCase() + group.slice(1);
    const panel = document.createElement("div");
    groups[group] = panel;
    panel.className = "appearance";
    details.append(summary, panel);
    o.append(details);
    if (group === "layout") panel.append(widthLabel);
    for (const [key, rule] of Object.entries(rules)) {
      if (
        !Object.hasOwn(current, key) ||
        key === "metric" ||
        (key === "grouping" && rules.source)
      )
        continue;
      const input = document.createElement(
        Array.isArray(rule) ? "select" : "input",
      );
      const label = document.createElement("label");
      input.name = key;
      if (input instanceof HTMLSelectElement) {
        if (key === "source" && !current.source)
          input.add(new Option("Saved values", ""));
        for (const value of rule as string[])
          input.add(
            new Option(
              value === "auto" && key === "unit" && units[current.source]
                ? "Auto (" + units[current.source] + ")"
                : value,
              value,
            ),
          );
      } else {
        input.maxLength = 160;
        input.placeholder =
          w.type === "table"
            ? w.rows.map((r) => r[0]).join(", ")
            : (w.labels || series[current.source]?.labels || []).join(", ");
      }
      input.value = current[key];
      input.oninput = () => {
        if (input.value === current[key]) delete changes[key];
        else changes[key] = input.value;
      };
      label.append(names[key] || key[0].toUpperCase() + key.slice(1), input);
      panel.append(label);
    }
  }
  const fields = groups.appearance;
  if (w.query) {
    const info = document.createElement("p");
    info.id = "queryInfo";
    info.textContent = [
      w.query.source,
      w.query.value,
      w.query.second,
      w.query.group ? "by " + w.query.group : "",
      w.query.where ? JSON.stringify(w.query.where) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    groups.data.prepend(info);
  }
  const backgroundFields = document.createElement("div");
  backgroundFields.className = "background-fields";
  backgroundFields.innerHTML =
    '<label>Background<input name="background" list="background-presets" placeholder="#RRGGBB" spellcheck="false"></label>' +
    '<datalist id="background-presets"><option value="default"><option value="dark"><option value="light"></datalist>' +
    '<label>Pick color<input type="color" name="backgroundPicker"></label>';
  const backgroundInput = backgroundFields.querySelector<HTMLInputElement>(
    '[name="background"]',
  );
  const backgroundPicker = backgroundFields.querySelector<HTMLInputElement>(
    '[name="backgroundPicker"]',
  );
  backgroundInput.value = w.style?.background || "default";
  backgroundPicker.value = backgroundHex(backgroundInput.value);
  backgroundPicker.oninput = () => {
    backgroundInput.value = backgroundPicker.value;
  };
  backgroundInput.oninput = () => {
    const value = backgroundInput.value.trim().toLowerCase();
    if (validStyle(w.type, "background", value))
      backgroundPicker.value = backgroundHex(value);
  };
  fields.append(backgroundFields);
  let draft = w;
  for (const [key, rule] of Object.entries(properties[w.type])) {
    if (key === "background") continue;
    if (rule === "pixels") {
      const label = document.createElement("label"),
        input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = "64";
      input.placeholder = "Auto";
      input.value = w.style?.[key] ?? "";
      input.onchange = () => {
        if (input.checkValidity())
          draft = setStyle(draft, key, input.value || "default");
        else input.reportValidity();
      };
      label.append(
        key === "radius" ? "Corner radius (px)" : "Padding (px)",
        input,
      );
      fields.append(label);
      continue;
    }
    const label = document.createElement("label");
    const input = document.createElement(rule === "hex" ? "input" : "select");
    if (input instanceof HTMLInputElement) {
      input.type = "color";
      input.value = chartColors(w)[0];
    } else {
      if (key === "palette" && w.style?.palette?.includes(","))
        input.add(new Option("Custom", w.style.palette));
      for (const option of rule as string[])
        input.add(new Option(option, option));
      input.value = w.style?.[key] || "default";
    }
    input.onchange = () => {
      draft = setStyle(draft, key, input.value);
      if (key === "palette")
        fields.querySelector<HTMLInputElement>(
          'input[name="accentColor"]',
        ).value = chartColors(draft)[0];
    };
    label.append(
      {
        size: "Title size",
        font: "Font",
        color: "Accent color",
        palette: "Palette",
        background: "Background",
      }[key],
      input,
    );
    if (key === "color") input.name = "accentColor";
    fields.append(label);
  }
  const error = document.createElement("div");
  error.setAttribute("role", "alert");
  o.append(error);
  function add(name, fn) {
    let b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => {
      let updated;
      try {
        const background = backgroundInput.value.trim() || "default";
        const styled =
          background === (draft.style?.background || "default")
            ? draft
            : setStyle(draft, "background", background);
        updated = Object.keys(changes).length
          ? configureOptions(styled, changes)
          : styled;
        if (updated.composition) validatePlan(updated, updated.composition);
      } catch (err) {
        error.textContent = err.message;
        return;
      }
      Object.assign(w, updated);
      w.width = +$("size").value;
      w.title = titleInput.value.trim() || updated.title;
      if (titleInput.value === draft.title) w.title = updated.title;
      fn();
      apply(s);
      $("edit").close();
    };
    if (name === "Apply changes") b.className = "primary";
    o.append(b);
  }
  if (w.composition || w.component)
    add("Restore standard chart", () => {
      delete w.composition;
      delete w.component;
    });
  if (["line", "bar", "donut"].includes(w.type))
    for (let t of ["line", "bar", "donut"])
      if (
        t !== w.type &&
        (t !== "donut" ||
          (w.values.every((n) => n >= 0) &&
            w.values.some(Boolean) &&
            !/^(pct|ratio)\(/i.test(w.query?.value)))
      )
        add("Use " + t, () => {
          w.type = t;
          if (w.query) w.query.view = t;
          delete w.composition;
          delete w.component;
        });
  if (i) add("← Earlier", () => a.splice(i - 1, 0, ...a.splice(i, 1)));
  if (i < a.length - 1)
    add("Later →", () => a.splice(i + 1, 0, ...a.splice(i, 1)));
  if (a.length > 1) add("Remove", () => a.splice(i, 1));
  add("Reset appearance", () => {
    delete w.style;
    if (w.options) {
      delete w.options.border;
      delete w.options.shadow;
    }
  });
  add("Apply changes", () => {});
  $("edit").showModal();
}
