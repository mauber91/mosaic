// MOBIUS answers independent choice questions in a single local inference.
// The command is always assembled here and validated by the normal tool executor.
interface MobiusQuestion {
  type: "choice";
  instructions: string;
  criteria: Record<string, string>;
}
interface MobiusAnswer {
  choice: string;
  probabilities: Record<string, number>;
}
const monthNames = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function mobiusQuestions(widgets: Widget[]): Record<string, MobiusQuestion> {
  const choice = (
    instructions: string,
    criteria: Record<string, string>,
  ): MobiusQuestion => ({ type: "choice", instructions, criteria });
  const setting = (field: string, options: string[]) =>
    choice(
      "Which " + field + " is explicitly requested? Ignore existing settings.",
      {
        unchanged: "No change requested",
        ...Object.fromEntries(options.map((value) => [value, value])),
        other: "A different or ambiguous value",
      },
    );
  return {
    intent: choice("Can the entire request be completed as one edit?", {
      set: "Only change preset background, palette, font, title size, width or an inclusive month range on existing widgets, same changes for all targets.",
      chart:
        "Only convert one existing line, bar or donut to another of those types.",
      fallback:
        "Anything else including a rename, copy, custom color, exclusions, deletion, new chart, calculation, ambiguity or mixed actions.",
    }),
    target: choice("Which existing widget or scope should be edited?", {
      ...Object.fromEntries(
        widgets.map((w, i) => [
          "w" + (i + 1),
          "Widget " + (i + 1) + ": " + w.title + " (" + w.type + ")",
        ]),
      ),
      all: "Entire dashboard, every widget",
      charts: "All charts only",
      other: "No clear match or a subset of several widgets",
    }),
    background: setting("background", ["dark", "light", "default"]),
    palette: setting("palette", Object.keys(palettes)),
    font: setting("font", ["mono", "serif", "default"]),
    size: setting("title size", ["large", "small", "default"]),
    width: setting("widget width", ["full", "half"]),
    chart: setting("new chart type", ["bar", "line", "donut"]),
    start: setting(
      "first month in the desired range, ignoring the old range",
      monthNames,
    ),
    end: setting(
      "last month in the desired range, ignoring the old range",
      monthNames,
    ),
  };
}

function mobiusCommand(
  questions: Record<string, MobiusQuestion>,
  answers: Record<string, MobiusAnswer>,
) {
  const selected: Record<string, string> = {};
  for (const [field, { criteria }] of Object.entries(questions)) {
    const answer = answers?.[field],
      key = answer?.choice;
    const scores = Object.keys(criteria).map((k) => answer?.probabilities?.[k]);
    if (
      typeof key !== "string" ||
      !Object.hasOwn(criteria, key) ||
      scores.some((p) => !Number.isFinite(p) || p < 0 || p > 1) ||
      Math.abs(scores.reduce((a, b) => a + b, 0) - 1) > 0.01
    )
      throw Error("Invalid MOBIUS answer for " + field);
    if (
      answer.probabilities[key] < 0.85 ||
      key === "other" ||
      key === "fallback"
    )
      throw Error("MOBIUS deferred " + field);
    if (key !== "unchanged") selected[field] = key;
  }
  const { intent, target, start, end, chart, ...settings } = selected;
  const id = target.startsWith("w") ? Number(target.slice(1)) : target;
  if (
    intent === "chart" &&
    chart &&
    typeof id === "number" &&
    !start &&
    !end &&
    !Object.keys(settings).length
  )
    return ["update", id, chart];
  if (intent !== "set" || chart)
    throw Error("Mixed chart edits need the chat model");
  const command: (string | number)[] = ["set", id];
  for (const [field, value] of Object.entries(settings))
    command.push(
      field,
      field === "width" ? (value === "full" ? 12 : 6) : value,
    );
  if (start || end) {
    const widget = typeof id === "number" && state.widgets[id - 1];
    const months = monthNames.slice(
      monthNames.indexOf(start),
      monthNames.indexOf(end) + 1,
    );
    if (
      !start ||
      !end ||
      !months.length ||
      !widget ||
      !simpleChart(widget) ||
      !months.every((m) => widget.labels?.includes(m))
    )
      throw Error("Unverified month range");
    command.push("filter", months.join(","));
  }
  if (command.length === 2) throw Error("No complete edit selected");
  return command;
}

async function decideMobius(
  run: DashboardRun,
  signal: AbortSignal,
  phase: Phase,
  checkCurrent: () => void,
) {
  const attempt: Attempt = { mode: "MOBIUS decisions", model: "MOBIUS" };
  run.attempts.push(attempt);
  const questions = mobiusQuestions(state.widgets);
  const began = clock();
  phase("MOBIUS decisions", began);
  try {
    const data = await api("decisions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
      body: JSON.stringify({ state: run.prompt, questions }),
    });
    attempt.elapsed = clock() - began;
    checkCurrent();
    phase("Validate MOBIUS edit");
    attempt.result = data.answers;
    if (data.usage)
      attempt.usage = {
        prompt_tokens: data.usage.input_tokens,
        completion_tokens: data.usage.output_tokens,
      };
    const command = mobiusCommand(questions, data.answers);
    attempt.parsed = command;
    const { next, resolved } = executeTool(
      command,
      run.prompt,
      [],
      (warning: string) => {
        throw Error(warning);
      },
    );
    if (!next) throw Error("No valid dashboard edit");
    attempt.resolved = resolved;
    return { next, command };
  } catch (error) {
    checkCurrent();
    attempt.issue = String(error.message).slice(0, 200);
    run.fallback =
      attempt.elapsed === undefined
        ? "MOBIUS unavailable or timed out"
        : attempt.issue;
  } finally {
    attempt.elapsed ??= clock() - began;
  }
  return undefined;
}
