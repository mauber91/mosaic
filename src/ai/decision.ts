function decisionCandidates(prompt) {
  const q = prompt
    .trim()
    .replace(/^please\s+/i, "")
    .replace(/[.!?]+$/, "");
  if (/\b(and|then|also|except|excluding|unless)\b|[;\n]/i.test(q)) return [];
  const widgets = state.widgets.map((w, index) => ({ ...w, id: index + 1 }));
  const normalizeName = (name) =>
    name
      .replace(/[“”"]/g, "")
      .replace(/^the\s+/i, "")
      .replace(/\s+(one|widget|chart)$/i, "")
      .trim()
      .toLowerCase();
  const matches = (target, eligible = widgets) => {
    const name = normalizeName(target);
    const index = name.match(/^(?:widget|chart)\s*#?\s*(\d+)$/)?.[1];
    if (index) return eligible.filter((w) => w.id === Number(index));
    const exact = eligible.filter((w) => normalizeName(w.title) === name);
    if (exact.length) return exact;
    if (name === "trend") return eligible.filter((w) => w.type === "line");
    return eligible.filter(
      (w) => normalizeName(w.title).includes(name) && name.length >= 3,
    );
  };

  let match = q.match(
    /^(?:i want\s+)?(?:give|make|match|copy)?\s*(?:all|every|each)\s+(?:widgets?|charts?)(?:\s+to)?(?:\s+have|\s+use|\s+with)?\s+(?:the\s+)?same\s+background(?:\s+colou?r)?\s+as\s+(.+)$/i,
  );
  if (match) {
    const target = /\b(?:all|every|each)\s+charts?\b/i.test(q)
      ? "charts"
      : "all";
    const sources = matches(match[1]);
    if (sources.length !== 1) return [];
    const [source] = sources;
    return [
      {
        description:
          "Copy the background of " +
          source.title +
          " to " +
          target +
          " widgets.",
        command: ["set", target, "background", "@" + source.id + ".background"],
      },
    ];
  }

  const patterns = [
    [
      /^(?:make|set|give)\s+(.+?)\s+(?:a\s+)?(dark|light|default|#[\da-f]{6})\s+background$/i,
      "background",
    ],
    [
      /^(?:add|show)\s+(?:value\s+)?units\s+(?:to|on|for)\s+(.+)$/i,
      "unit",
      "auto",
    ],
    [/^(?:show|display)\s+(.+?)\s+as\s+percentages$/i, "percentage", "on"],
    [
      /^sort\s+(.+?)\s+(ascending|descending|from lowest to highest|from highest to lowest)$/i,
      "sort",
    ],
    [
      /^(?:turn|change|convert|show)\s+(.+?)\s+(?:into|to|as)\s+(bars?|line|donut)(?:\s+chart)?$/i,
      "type",
    ],
    [/^make\s+(.+?)\s+(full|half)[ -]width$/i, "width"],
    [
      /^(?:turn|switch)\s+(off|on)\s+tooltips\s+(?:on|for)\s+(.+)$/i,
      "tooltips",
    ],
  ];
  for (const [pattern, property, fixedValue] of patterns) {
    match = q.match(pattern);
    if (!match) continue;
    const target = match[property === "tooltips" ? 2 : 1];
    const phrase =
      fixedValue || match[property === "tooltips" ? 1 : 2].toLowerCase();
    const value =
      {
        ascending: "asc",
        descending: "desc",
        "from lowest to highest": "asc",
        "from highest to lowest": "desc",
        bars: "bar",
        full: 12,
        half: 6,
      }[phrase] ?? phrase;
    const describe = (name) => {
      switch (property) {
        case "background":
          return "Give " + name + " a " + value + " background.";
        case "unit":
          return "Show units on the values in " + name + ".";
        case "percentage":
          return "Show " + name + " as percentages.";
        case "sort":
          return "Sort " + name + " " + phrase + ".";
        case "type":
          return "Change " + name + " to a " + value + " chart.";
        case "width":
          return "Make " + name + " " + phrase + " width.";
        case "tooltips":
          return "Turn " + value + " tooltips on " + name + ".";
      }
      return undefined;
    };
    const broad = /^(?:all|every|each)\s+(widgets?|charts?)$/i.exec(target);
    if (broad && property !== "type") {
      const selector = /^chart/i.test(broad[1]) ? "charts" : "all";
      return [
        {
          description: describe(target),
          command: ["set", selector, property, value],
        },
      ];
    }
    return matches(
      target,
      property === "type" ? widgets.filter(simpleChart) : widgets,
    ).map((w) => ({
      description: describe("widget " + w.id + " (" + w.title + ")"),
      command:
        property === "type"
          ? ["update", w.id, value]
          : ["set", w.id, property, value],
    }));
  }
  return [];
}

async function decideEdit(run, id, signal, phase, checkCurrent) {
  if (!id) {
    run.fallback = "No loaded decision model";
    return undefined;
  }
  const candidates = decisionCandidates(run.prompt);
  if (!candidates.length) {
    run.fallback = "Request needs the regular model";
    return undefined;
  }
  const attempt: Attempt = { mode: "Decision model", model: id };
  run.attempts.push(attempt);
  const criteria = Object.fromEntries(
    candidates.map((candidate, i) => ["edit_" + i, candidate.description]),
  );
  criteria.fallback = "A different edit or an unclear request.";
  const start = clock();
  phase("Decision request", start);
  try {
    const data = await api("systemone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.any([signal, AbortSignal.timeout(2200)]),
      body: JSON.stringify({
        model: id,
        state: run.prompt,
        questions: {
          edit: {
            type: "choice",
            criteria,
            instructions: "Which action did the user request?",
          },
        },
      }),
    });
    attempt.elapsed = clock() - start;
    phase("Validate decision");
    checkCurrent();
    const answer = data.answers?.edit;
    attempt.result = answer;
    if (data.usage)
      attempt.usage = {
        prompt_tokens: data.usage.input_tokens,
        completion_tokens: data.usage.output_tokens,
      };
    const key = answer?.choice;
    const choice = typeof key === "string" && key.match(/^edit_(\d+)$/);
    const candidate = choice && candidates[Number(choice[1])];
    const probability = answer?.probabilities?.[key];
    const alternatives = Object.keys(criteria)
      .filter((k) => k !== key)
      .map((k) => answer?.probabilities?.[k]);
    const valid = (value) => Number.isFinite(value) && value >= 0 && value <= 1;
    if (
      !candidate ||
      ![probability, ...alternatives].every(valid) ||
      probability < 0.85 ||
      probability - Math.max(...alternatives) < 0.2
    ) {
      run.fallback = "No confident decision";
      return undefined;
    }
    attempt.parsed = candidate.command;
    const { next, resolved } = executeTool(candidate.command, run.prompt);
    if (!next) throw Error("Decision did not produce a valid edit.");
    attempt.resolved = resolved;
    return { next, command: candidate.command };
  } catch (error) {
    checkCurrent();
    attempt.issue = String(error.message).slice(0, 200);
    run.fallback = "Decision request failed or returned an invalid edit";
  } finally {
    attempt.elapsed ??= clock() - start;
  }
  return undefined;
}
