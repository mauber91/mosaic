const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const activeEffects = new Set<Animation>();
function finishEffects() {
  for (const effect of activeEffects) effect.finish();
}
reducedMotion.addEventListener("change", finishEffects);
function tween(node, frames, duration = 270, delay = 0, cleanup?: () => void) {
  if (
    !node ||
    reducedMotion.matches ||
    !node.animate ||
    document.hidden ||
    node.closest('[data-animation="off"]')
  ) {
    cleanup?.();
    return;
  }
  const effect = node.animate(frames, {
    duration,
    delay,
    fill: "backwards",
    easing: "cubic-bezier(.2,.75,.25,1)",
  });
  activeEffects.add(effect);
  effect.onfinish = effect.oncancel = () => {
    activeEffects.delete(effect);
    cleanup?.();
  };
}
function revealChart(body, type) {
  if (type === "bar" || type === "grouped") {
    const grouped = type === "grouped";
    body
      .querySelectorAll(grouped ? ".bars span" : ".track i")
      .forEach((bar, i) => {
        tween(
          bar,
          [
            { clipPath: grouped ? "inset(100% 0 0 0)" : "inset(0 100% 0 0)" },
            { clipPath: grouped ? "inset(-22px 0 0 0)" : "inset(0 0 0 0)" },
          ],
          320,
          Math.min(i * 14, 100),
        );
      });
  } else if (type === "line" && body.querySelector(".plot")) {
    tween(
      body.querySelector(".plot"),
      [{ clipPath: "inset(-6px 100% -6px -6px)" }, { clipPath: "inset(-6px)" }],
      390,
    );
  } else if (type === "donut") {
    tween(
      body.querySelector(".ring"),
      [
        { opacity: 0, transform: "scale(.84)" },
        { opacity: 1, transform: "none" },
      ],
      340,
    );
    tween(body.querySelector(".legend"), [
      { opacity: 0, transform: "translateX(8px)" },
      { opacity: 1, transform: "none" },
    ]);
  } else tween(body, [{ opacity: 0 }, { opacity: 1 }]);
}
function recolor(body, html) {
  // Interpolate only the marks that changed, leaving labels and axes intact.
  const template = document.createElement("template");
  template.innerHTML = html;
  const marks =
    ".track i,.bars span,.dot,.ring,stop,circle,path[stroke-linejoin]";
  const fresh = template.content.querySelectorAll<HTMLElement | SVGElement>(
    marks,
  );
  body.querySelectorAll(marks).forEach((node, i) => {
    const next = fresh[i];
    if (node.matches(".ring")) {
      const gradient = node.style.background;
      if (gradient === next.style.background) return;
      node.style.background = next.style.background;
      const layer = document.createElement("span");
      layer.className = "previous-ring";
      layer.style.background = gradient;
      node.append(layer);
      tween(layer, [{ opacity: 1 }, { opacity: 0 }], 320, 0, () =>
        layer.remove(),
      );
    } else if (node instanceof SVGElement) {
      const attr = node.matches("stop")
        ? "stop-color"
        : node.matches("circle")
          ? "fill"
          : "stroke";
      const prop = attr === "stop-color" ? "stopColor" : attr;
      const from = node.getAttribute(attr),
        to = next.getAttribute(attr);
      if (from === to) return;
      node.setAttribute(attr, to);
      tween(node, [{ [prop]: from }, { [prop]: to }], 320);
    } else {
      const from = node.style.backgroundColor,
        to = next.style.backgroundColor;
      if (from === to) return;
      node.style.backgroundColor = to;
      tween(node, [{ backgroundColor: from }, { backgroundColor: to }], 310);
    }
  });
}
function cardAttributes(card, w, i) {
  card.style.setProperty("--w", w.width);
  card.style.borderRadius =
    w.style?.radius != null ? w.style.radius + "px" : "";
  card.style.padding = w.style?.padding != null ? w.style.padding + "px" : "";
  card.style.setProperty("--accent", chartColors(w)[0]);
  const storedBackground = w.style?.background || "default";
  const background = backgroundHex(storedBackground);
  const dark = darkBackground(background);
  card.style.setProperty("--widget-background", background);
  card.style.setProperty("--widget-text", dark ? "#ffffff" : "#000000");
  card.dataset.tone = dark ? "dark" : "light";
  card.dataset.customBackground = String(hexColor.test(storedBackground));
  card.dataset.accent = String(Boolean(w.style?.palette || w.style?.color));
  for (const key of [
    "border",
    "shadow",
    "height",
    "spacing",
    "interaction",
    "animation",
  ])
    card.dataset[key] = w.options?.[key] || "";
  card.classList.toggle("wide", w.width >= 7);
  for (const key of ["background", "font", "size"])
    card.dataset[key] = w.style?.[key] || "";
  const button = card.querySelector(".tool");
  button.setAttribute("aria-label", "Edit widget " + (i + 1));
  button.onclick = () => configure(i);
}
// Independent of widget positions so moved SVG charts keep unique gradient IDs.
let gradientId = 0;
function newCard(w, i) {
  const card = document.createElement("article");
  card.innerHTML =
    "<div class=row><h3></h3><button class=tool>•••</button></div><div class=widget-body></div>";
  card.querySelector("h3").textContent = w.title;
  card.querySelector(".widget-body").innerHTML = content(w, i, ++gradientId);
  cardAttributes(card, w, i);
  return card;
}
function renderCards(previous, op) {
  finishEffects();
  const grid = $("grid"),
    widgets = state.widgets;
  if (!op || previous.length !== grid.children.length) {
    grid.replaceChildren(...widgets.map(newCard));
    return;
  }
  const [action, target] = op;
  const rows = previous.map((w, i) => ({ w, card: grid.children[i] }));
  if (action === "dashboard") {
    // A template can already be partly present. Keep identical cards in place.
    rows.forEach((row, i) => {
      if (JSON.stringify(row.w) === JSON.stringify(widgets[i])) return;
      row.card.remove();
      rows[i] = null;
    });
  }
  const moved =
    action === "move" ? rows.splice(Number(target) - 1, 1)[0] : null;
  if (moved) rows.splice(op[2] - 1, 0, moved);
  const animate = !reducedMotion.matches && !document.hidden && !!grid.animate;
  for (const [i, row] of rows.entries()) {
    if (
      animate &&
      row &&
      (row === moved ||
        action === "remove" ||
        row.w.width !== widgets[i]?.width)
    )
      row.rect = row.card.getBoundingClientRect();
  }
  if (action === "remove") {
    // The exiting card leaves grid flow immediately. Neighbours never get a transition.
    for (let i = rows.length - 1; i >= 0; i--) {
      const { w, card, rect } = rows[i];
      if (widgets.includes(w)) continue;
      rows.splice(i, 1);
      card.remove();
      if (!animate) continue;
      card.inert = true;
      card.setAttribute("aria-hidden", "true");
      Object.assign(card.style, {
        position: "fixed",
        zIndex: 2,
        pointerEvents: "none",
        left: rect.left + "px",
        top: rect.top + "px",
        width: rect.width + "px",
        height: rect.height + "px",
      });
      document.body.append(card);
      tween(
        card,
        [
          { opacity: 1, transform: "none" },
          { opacity: 0, transform: "translateY(-7px) scale(.96)" },
        ],
        185,
        0,
        () => card.remove(),
      );
    }
  }
  if (moved) grid.insertBefore(moved.card, rows[op[2]]?.card || null);
  const geometry = [];
  widgets.forEach((w, i) => {
    const row = rows[i];
    if (!row) {
      const card = newCard(w, i);
      grid.insertBefore(card, grid.children[i] || null);
      tween(
        card,
        [
          { opacity: 0, transform: "translateY(12px) scale(.985)" },
          { opacity: 1, transform: "none" },
        ],
        320,
        action === "dashboard" ? Math.min(i * 35, 140) : 0,
      );
      return;
    }
    const { w: old, card, rect } = row;
    if (old === w && row !== moved && action !== "remove" && action !== "move")
      return;
    const a = old.style || {},
      b = w.style || {};
    const heading = card.querySelector("h3"),
      body = card.querySelector(".widget-body");
    if (row === moved || old.width !== w.width) geometry.push({ card, rect });
    card.classList.toggle(
      "blend-background",
      a.background !== b.background &&
        animate &&
        w.options?.animation !== "off",
    );
    cardAttributes(card, w, i);
    if (old === w) return;
    if (old.title !== w.title || a.size !== b.size || a.font !== b.font) {
      heading.textContent = w.title;
      tween(
        heading,
        [
          { opacity: 0.15, transform: "translateY(5px)" },
          { opacity: 1, transform: "none" },
        ],
        230,
      );
    }
    const bodyChanged = [
      "filter",
      "aggregation",
      "unit",
      "precision",
      "currency",
      "percentage",
      "sort",
      "tooltips",
    ].some((key) => old.options?.[key] !== w.options?.[key]);
    const seriesChanged =
      old.values !== w.values &&
      (JSON.stringify(old.values) !== JSON.stringify(w.values) ||
        JSON.stringify(old.labels) !== JSON.stringify(w.labels));
    const redrawVega =
      w.type === "vega" &&
      (a.palette !== b.palette ||
        a.color !== b.color ||
        a.background !== b.background ||
        old.width !== w.width);
    if (
      old.type !== w.type ||
      action === "replace" ||
      bodyChanged ||
      old.by !== w.by ||
      seriesChanged ||
      redrawVega ||
      old.component !== w.component ||
      (w.component && old.style !== w.style) ||
      old.composition !== w.composition ||
      (w.composition && (a.palette !== b.palette || a.color !== b.color))
    ) {
      body.innerHTML = content(w, i, ++gradientId);
      if (w.composition || bodyChanged)
        tween(body, [
          { opacity: 0.35, transform: "translateY(4px)" },
          { opacity: 1, transform: "none" },
        ]);
      else revealChart(body, w.type);
    } else {
      if (a.palette !== b.palette || a.color !== b.color)
        recolor(body, content(w, i, gradientId));
      if (a.font !== b.font) {
        for (const text of body.querySelectorAll(
          ".ticks,.labels,.legend,.hole,.value,.tag,table,p,.bars small,.row:not(:has(.spark,.dot))",
        ))
          tween(text, [{ opacity: 0.55 }, { opacity: 1 }], 210);
      }
    }
  });
  // Measure only selected cards after layout. Interpolate width without stretching text.
  if (animate)
    for (const { card, rect } of geometry) {
      const to = card.getBoundingClientRect();
      const dx = rect.left - to.left,
        dy = rect.top - to.top;
      if (!dx && !dy && rect.width === to.width) continue;
      tween(
        card,
        [
          {
            transform: "translate(" + dx + "px," + dy + "px)",
            width: rect.width + "px",
            zIndex: 1,
          },
          { transform: "translate(0,0)", width: to.width + "px", zIndex: 1 },
        ],
        340,
      );
    }
}
function render(phase?: Phase, previous?: Widget[], op?: unknown[]) {
  revision++;
  renderIdeas();
  $("title").textContent = state.title;
  $("undo").disabled = !historyStack.length;
  renderCards(previous, op);
  // Manual edits, Undo and restored dashboards have no model run to await.
  state.widgets.forEach((w, i) => {
    const target = $("grid").children[i].querySelector(".vega-pending");
    if (!target) return;
    renderVega(w)
      .then(() => {
        target.outerHTML = vegaImages.get(w);
      })
      .catch((err) => {
        target.textContent = "Chart unavailable. " + err.message;
      });
  });
  phase?.("Save dashboard");
  try {
    localStorage.mosaic = JSON.stringify(state);
  } catch {}
}
