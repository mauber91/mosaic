const base = location.protocol === "file:" ? "http://127.0.0.1:1234" : "";
let canStream = !!base,
  canPrefill = !!base;
let decisionModel = "";
const usePrefill = (id) =>
  canPrefill && /^thinkingmachines\/inkling-2-mini$/i.test(id);
async function api(path: string, opts?: RequestInit) {
  const r = await fetch(base + "/v1/" + path, opts);
  if (path === "models")
    canPrefill = !!base || r.headers.has("X-Mosaic-Completions");
  if (path === "models") canStream = !!base || r.headers.has("X-Mosaic-Stream");
  const d = await r.json();
  if (!r.ok || d.error)
    throw Error(d.error?.message || d.error || r.statusText);
  return d;
}
try {
  const saved = localStorage.mosaicProtocol;
  if (["native", "hybrid", "mobius", "mobius-only"].includes(saved))
    $("protocol").value = saved;
} catch {}
function showRoute() {
  const protocol = $("protocol").value;
  const regular = usePrefill(model) ? "Inkling compact" : "Compact chat";
  const label =
    protocol === "mobius"
      ? "MOBIUS + chat"
      : protocol === "mobius-only"
        ? "MOBIUS only"
        : protocol === "hybrid"
          ? "Hybrid · " + (decisionModel || regular + " fallback")
          : protocol === "native"
            ? "Native functions"
            : regular;
  $("route").textContent =
    model || protocol.startsWith("mobius") ? " · " + label : "";
}
$("protocol").onchange = () => {
  try {
    localStorage.mosaicProtocol = $("protocol").value;
  } catch {}
  showRoute();
};
function selectModel() {
  model = $("models").value;
  showRoute();
  $("status").textContent = model || "Select local model";
  $("status").classList.toggle("on", !!model);
  try {
    localStorage.model = model;
  } catch {}
}
async function connect() {
  $("health").textContent = "Checking server…";
  $("models").innerHTML = '<option value="">Choose a model</option>';
  try {
    const [available, catalog] = await Promise.all([
      api("models", { signal: AbortSignal.timeout(5000) }),
      fetch(base + "/api/v1/models", { signal: AbortSignal.timeout(2000) })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => (Array.isArray(data?.models) ? data.models : []))
        .catch(() => []),
    ]);
    const decisionEntries = catalog.filter(
      (entry) => entry.type === "decision",
    );
    decisionModel =
      decisionEntries
        .flatMap((entry) => entry.loaded_instances || [])
        .find((instance) => typeof instance.id === "string" && instance.id)
        ?.id || "";
    const excluded = new Set(
      catalog
        .filter(
          (entry) => entry.type === "embedding" || entry.type === "decision",
        )
        .flatMap((entry) => [
          entry.key,
          ...(entry.loaded_instances || []).map((instance) => instance.id),
        ]),
    );
    const ids = available.data
      .map((entry) => entry.id)
      .filter(
        (id) =>
          typeof id === "string" && !excluded.has(id) && !id.includes("embed"),
      );
    const loaded = new Set(
      catalog
        .filter((entry) => entry.type === "llm")
        .flatMap((entry) =>
          (entry.loaded_instances || []).map((instance) => instance.id),
        ),
    );
    const preferred = ids.filter((id) => loaded.has(id));
    const defaults = preferred.length ? preferred : ids;
    for (const id of ids) $("models").add(new Option(id, id));
    let saved;
    try {
      saved = localStorage.model;
    } catch {}
    $("models").value = ids.includes(saved)
      ? saved
      : defaults.find(usePrefill) || defaults[0] || "";
    $("health").textContent = ids.length
      ? "Select the model ID used by your server."
      : "No chat models found.";
    selectModel();
  } catch (e) {
    decisionModel = "";
    model = "";
    showRoute();
    $("status").classList.remove("on");
    $("status").textContent = "Server offline · Settings";
    $("health").textContent = "Connection failed. " + e.message.slice(0, 180);
  }
}
$("models").onchange = selectModel;
$("refresh").onclick = connect;
$("status").onclick = () => $("settings").showModal();
$("ideas").onclick = (e) => {
  if (e.target instanceof HTMLButtonElement && !speechSession) {
    $("promptBox").value = e.target.textContent;
    $("promptBox").focus();
  }
};
// The initial inventory excludes datasets. Reads can request a local sample.
