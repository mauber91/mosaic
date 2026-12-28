const clock = () => performance.now();
const ms = (n) =>
  n == null
    ? "—"
    : n >= 1000
      ? (n / 1000).toFixed(2) + " s"
      : n < 0.1
        ? "<0.1 ms"
        : n.toFixed(n < 10 ? 1 : 0) + " ms";
const limit = 50;
let historyRuns = [],
  db,
  activeRun;
function inspectRun() {
  const box = $("inspection");
  box.replaceChildren();
  function line(value, style = "", tag = "p", parent = box) {
    const el = document.createElement(tag);
    el.className = style;
    el.textContent = value;
    parent.append(el);
    return el;
  }
  const run = historyRuns.find((r) => r.id === $("runList").value);
  if (run) {
    line(run.prompt);
    line(ms(run.total) + " · " + run.status, "duration");
    line(
      (run.mobius && run.attempts.length === 1 ? "MOBIUS" : run.model) +
        " · " +
        new Date(run.date).toLocaleString(),
      "muted",
    );
    if (run.native !== undefined) {
      const calls = run.attempts;
      const total = (key) =>
        calls.length && calls.every((a) => Number.isFinite(a.usage?.[key]))
          ? calls.reduce((sum, a) => sum + a.usage[key], 0)
          : "—";
      line(
        [
          run.mobius
            ? run.hybrid
              ? "MOBIUS + chat"
              : "MOBIUS only"
            : run.hybrid
              ? "Hybrid"
              : run.native
                ? "Native functions"
                : "Compact JSON",
          calls.length + " model call" + (calls.length === 1 ? "" : "s"),
          "Total input " + total("prompt_tokens"),
          "Total output " + total("completion_tokens"),
        ].join(" · "),
      );
    }
    if (run.route) line("Route · " + run.route, "muted");
    if (run.fallback) line(run.fallback, "muted");
    for (const warning of run.warnings || []) line(warning, "muted");
    if (run.error) line(run.error);
    const longest = run.steps.reduce((a, b) => (a.time >= b.time ? a : b));
    line("Longest step · " + longest.name + " (" + ms(longest.time) + ")");
    let lastAttempt;
    for (const step of run.steps) {
      if (run.attempts.length > 1 && lastAttempt !== step.attempt) {
        line("Model call " + step.attempt, "muted");
        lastAttempt = step.attempt;
      }
      const row = line(
        "",
        "phase" + (step === longest ? " slowest" : ""),
        "div",
      );
      const share = (100 * step.time) / (run.total || 1);
      line(step.name, "", "div", row);
      const track = line("", "track", "div", row);
      line("", "", "div", track).style.width = share + "%";
      line(ms(step.time), "", "span", row);
      line(share < 1 ? "<1%" : Math.round(share) + "%", "muted", "span", row);
    }
    if (run.frame) line(run.frame, "muted");
    for (const [i, a] of run.attempts.entries()) {
      const usage = a.usage || {};
      const count = usage.completion_tokens;
      const rate =
        a.first != null && count > 1 && a.elapsed > a.first
          ? (((count - 1) * 1000) / (a.elapsed - a.first)).toFixed(1)
          : "—";
      line(
        (a.mode || "Full dashboard") +
          (a.model ? " · " + a.model : "") +
          " · Call " +
          (i + 1) +
          " · Model request " +
          ms(a.elapsed) +
          " · First token " +
          ms(a.first) +
          " · First output " +
          ms(a.text),
      );
      line(
        "Input " +
          (usage.prompt_tokens ?? "—") +
          " · Output " +
          (count ?? "—") +
          " · Reasoning " +
          (usage.completion_tokens_details?.reasoning_tokens ?? "—") +
          " · Est. tokens/s " +
          rate +
          " · Finish " +
          (a.finish || "—"),
        "muted",
      );
      if (a.issue) line(a.issue, "muted");
      if (a.buffered)
        line(
          "Buffered response. First-token timing unavailable." +
            (run.legacy
              ? " Restart Mosaic’s Python launcher and refresh to enable streaming."
              : ""),
          "muted",
        );
      for (const [title, value] of [
        ["Raw response", a.calls || a.raw],
        [
          a.layoutPrompt
            ? "Layout plan"
            : a.mode
              ? "Parsed command"
              : "Parsed dashboard",
          a.parsed,
        ],
        ["Tool result", a.result],
        ["Resolved edit", a.resolved],
        ["Retry prompt", a.retryPrompt],
        ["Layout prompt", a.layoutPrompt],
      ]) {
        if (value == null) continue;
        const details = line("", "", "details");
        line(title, "", "summary", details);
        line(
          typeof value === "string" ? value : JSON.stringify(value, null, 2),
          "",
          "pre",
          details,
        );
      }
    }
    const details = line("", "", "details");
    line("System prompt", "", "summary", details);
    line(run.system, "", "pre", details);
  } else line("Submit a prompt to see how long each step takes.");
  line(
    db
      ? "Last 50 runs saved in this browser, including prompts and dashboard responses."
      : "History is available in this tab only.",
    "muted",
  );
}
function showRuns() {
  const list = $("runList");
  list.replaceChildren();
  for (const r of historyRuns)
    list.add(
      new Option(
        new Date(r.date).toLocaleTimeString() +
          " · " +
          r.status +
          " · " +
          ms(r.total) +
          " · " +
          r.prompt.slice(0, 90),
        r.id,
      ),
    );
  list.disabled = $("clearRuns").disabled = !historyRuns.length;
  const r = historyRuns[0];
  $("latest").textContent = activeRun
    ? "Running…"
    : r
      ? r.status + " · " + ms(r.total) + " · " + historyRuns.length + " saved"
      : "No runs yet";
  if ($("runs").open) inspectRun();
}
$("runs").ontoggle = () => {
  if ($("runs").open) inspectRun();
};
$("runList").onchange = inspectRun;
function storageFailed() {
  db = null;
  if ($("runs").open) inspectRun();
}
function saveRun(run) {
  historyRuns.unshift(run);
  const old = historyRuns.splice(limit);
  if (db) {
    try {
      const tx = db.transaction("runs", "readwrite");
      tx.onabort = storageFailed;
      const store = tx.objectStore("runs");
      store.put(run);
      for (const r of old) store.delete(r.id);
    } catch {
      storageFailed();
    }
  }
  showRuns();
}
$("clearRuns").onclick = () => {
  if (
    !confirm(
      "Clear all saved run timings, prompts and responses in this browser?",
    )
  )
    return;
  if (db) {
    const req = db.transaction("runs", "readwrite").objectStore("runs").clear();
    req.onerror = () => alert("Could not clear stored history.");
  }
  historyRuns = [];
  showRuns();
};
showRuns();
try {
  const open = indexedDB.open("mosaic-timings", 1);
  open.onupgradeneeded = () =>
    open.result.createObjectStore("runs", { keyPath: "id" });
  open.onsuccess = () => {
    db = open.result;
    const read = db.transaction("runs").objectStore("runs").getAll();
    read.onsuccess = () => {
      const pending = historyRuns;
      historyRuns = read.result.sort((a, b) => b.date - a.date);
      for (const r of pending.reverse()) saveRun(r);
      showRuns();
    };
    read.onerror = storageFailed;
  };
} catch {
  storageFailed();
}
