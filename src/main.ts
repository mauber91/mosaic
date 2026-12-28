$("promptBox").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (!event.repeat && !controller && !speechSession) $("ask").requestSubmit();
});
$("ask").onsubmit = async (e) => {
  const start = clock();
  e.preventDefault();
  if (speechSession) return;
  if (controller) {
    controller.abort();
    return;
  }
  const protocol = $("protocol").value;
  const mobius = protocol === "mobius" || protocol === "mobius-only";
  const standalone = protocol === "mobius-only";
  if (!model && !mobius) {
    $("settings").showModal();
    return;
  }
  const q = $("promptBox").value.trim();
  if (!q) return;
  const rev = revision,
    msg = $("msg"),
    chosen = standalone ? "MOBIUS" : model;
  const native = $("protocol").value === "native";
  const hybrid = protocol === "hybrid" || protocol === "mobius";
  const run: DashboardRun = {
    id: crypto.randomUUID(),
    date: Date.now(),
    model: chosen,
    prompt: q,
    native,
    hybrid,
    mobius,
    system: "",
    attempts: [],
    steps: [],
    legacy: !canStream,
  };
  let previous = start,
    name = "Prepare request",
    attempt = 1,
    timedOut = false;
  function phase(next, now = clock(), label = name) {
    run.steps.push({ name: label, time: now - previous, attempt });
    previous = now;
    name = next;
  }
  activeRun = run;
  $("latest").textContent = "Running…";
  controller = new AbortController();
  function checkCurrent() {
    if (controller.signal.aborted || rev !== revision || $("edit").open)
      throw Error("Dashboard changed while generating. Submit again.");
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller?.abort();
  }, 175000);
  $("send").textContent = "Stop";
  $("speak").disabled = true;
  $("voiceStatus").textContent = "";
  msg.textContent = "";
  try {
    if (/<\|/.test(q + run.system))
      throw Error("Unsupported model control token.");
    phase("Route request");
    let edit;
    if (hybrid || mobius) {
      edit = mobius
        ? await decideMobius(run, controller.signal, phase, checkCurrent)
        : await decideEdit(
            run,
            decisionModel,
            controller.signal,
            phase,
            checkCurrent,
          );
      checkCurrent();
      if (!edit && mobius && (standalone || !chosen)) {
        run.route = "MOBIUS";
        throw Error(
          (run.fallback || "No confident edit") +
            (standalone
              ? ". Chat fallback disabled."
              : ". No chat model available."),
        );
      }
      if (!edit && run.attempts.length) {
        phase("Prepare fallback");
        attempt++;
        $("latest").textContent = "Using " + chosen + "…";
      }
    }
    if (!edit) {
      phase("Prepare model tools");
      edit = await planEdit(
        run,
        controller.signal,
        phase,
        checkCurrent,
        () => attempt++,
      );
    } else run.route = mobius ? "MOBIUS" : "Decision model · " + decisionModel;
    if (edit.preview) {
      clearTimeout(timer);
      phase("Review preview");
      const accepted = await previewComponent(
        edit.next.widgets[edit.preview - 1],
      );
      checkCurrent();
      if (!accepted) {
        run.status = "Discarded";
        phase(null);
        return;
      }
    }
    const plots = edit.next.widgets.filter(
      (w) => w.type === "vega" && !vegaImages.has(w),
    );
    if (plots.length) {
      phase("Render Vega-Lite");
      await Promise.all(plots.map(renderVega));
      checkCurrent();
    }
    phase("Update state");
    apply(edit.next, phase, edit.command);
    clearTimeout(timer);
    $("send").disabled = true;
    msg.textContent = run.warnings?.join(" ") || "";
    if ($("promptBox").value.trim() === q) $("promptBox").value = "";
    phase("Wait for frame");
    const framed = await waitForFrame();
    run.frame = framed
      ? "Frame time estimates visibility using two animation frames. It includes browser scheduling."
      : "Frame unavailable (tab hidden or delayed). Total ends at the dashboard update.";
    run.status = "Applied";
    if (framed) phase(null);
  } catch (err) {
    phase(null);
    run.status = timedOut
      ? "Timed out"
      : controller.signal.aborted
        ? "Stopped"
        : err instanceof Clarification
          ? "Needs clarification"
          : "Failed";
    run.error = timedOut
      ? "Generation timed out."
      : controller.signal.aborted
        ? "Generation stopped."
        : err.message.slice(0, 300);
    msg.textContent = run.error;
  } finally {
    clearTimeout(timer);
    controller = null;
    $("send").disabled = false;
    $("speak").disabled = false;
    $("send").textContent = "Generate";
    run.total = previous - start;
    activeRun = null;
    const appliedModel =
      mobius && run.attempts.length === 1
        ? "MOBIUS"
        : hybrid && !run.fallback
          ? run.attempts[0]?.model || chosen
          : chosen;
    $("timing").textContent =
      appliedModel + " · " + run.status + " · " + ms(run.total);
    saveRun(run);
  }
};
try {
  state = normalize(JSON.parse(localStorage.mosaic));
} catch {}
render();
connect();
