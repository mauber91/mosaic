function versions() {
  try {
    const saved = JSON.parse(localStorage.mosaicVersions || "[]");
    return Array.isArray(saved) ? saved.slice(0, 30) : [];
  } catch {
    return [];
  }
}
function snapshot(): void {
  const entries = versions();
  entries.unshift({ time: Date.now(), dashboard: state });
  entries.length = Math.min(30, entries.length);
  while (entries.length) {
    try {
      const json = JSON.stringify(entries);
      if (json.length <= 750000) {
        localStorage.mosaicVersions = json;
        return;
      }
    } catch {}
    entries.pop();
  }
  $("versions").title =
    "Storage unavailable. Only Undo is available for this edit.";
}
$("versions").onclick = () => {
  const list = $("versionsList"),
    entries = versions();
  list.textContent = entries.length
    ? ""
    : "Your first edit will save a snapshot here.";
  for (const { time, dashboard } of entries) {
    const btn = document.createElement("button");
    btn.textContent =
      "Restore " +
      dashboard.title +
      " · " +
      dashboard.widgets.length +
      " widgets · " +
      new Date(time).toLocaleString();
    btn.onclick = () => {
      try {
        apply(normalize(dashboard));
        $("versionsDialog").close();
      } catch {
        btn.textContent = "Unable to restore this version.";
      }
    };
    list.append(btn);
  }
  $("versionsDialog").showModal();
};
function apply(s: Dashboard, phase?: Phase, op?: unknown[]) {
  snapshot();
  const previous = state.widgets;
  historyStack.push(state);
  if (historyStack.length > 30) historyStack.shift();
  state = s;
  phase?.("Build dashboard DOM");
  render(phase, previous, op);
}
$("undo").onclick = () => {
  snapshot();
  state = historyStack.pop();
  render();
};
$("reset").onclick = () => apply(initial);
$("code").onclick = () => {
  $("source").textContent = JSON.stringify(state, null, 2);
  $("spec").showModal();
};
