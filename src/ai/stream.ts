async function completion(
  body: string,
  signal: AbortSignal,
  a: Attempt,
  phase: Phase,
) {
  const start = clock();
  phase("Model request", start);
  try {
    const response = await fetch(
      base + (a.prefill ? "/v1/completions" : "/v1/chat/completions"),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal,
        body,
      },
    );
    a.buffered = !response.headers
      .get("content-type")
      ?.includes("text/event-stream");
    if (a.buffered || !response.ok) {
      const data = await response.json();
      if (!response.ok || data.error)
        throw Error(data.error?.message || data.error || response.statusText);
      a.usage = data.usage;
      a.finish = data.choices?.[0]?.finish_reason;
      a.calls = data.choices?.[0]?.message?.tool_calls;
      a.raw =
        data.choices?.[0]?.text ?? data.choices?.[0]?.message?.content ?? "";
      return;
    }
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let pending = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) throw Error("Model stream ended before completion.");
        const lines = (pending + value).split("\n");
        pending = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") return;
          const event = JSON.parse(payload);
          if (event.error) throw Error(event.error.message || event.error);
          if (event.usage) a.usage = event.usage;
          const choice = event.choices?.[0],
            delta = a.prefill ? { content: choice?.text } : choice?.delta;
          if (choice?.finish_reason) a.finish = choice.finish_reason;
          const hasOutput = delta?.content || delta?.tool_calls?.length;
          if (hasOutput || delta?.reasoning_content || delta?.reasoning) {
            const now = clock();
            const first = a.first == null;
            if (first) {
              a.first = now - start;
              phase(
                hasOutput ? "Generate & stream" : "Before answer text",
                now,
                "Wait for first token",
              );
            }
            if (hasOutput) {
              if (a.text == null && !first) phase("Generate & stream", now);
              a.text ??= now - start;
              a.raw += delta.content || "";
              for (const part of delta.tool_calls || []) {
                a.calls ??= [];
                const index = part.index ?? 0;
                if (
                  !Number.isInteger(index) ||
                  index < 0 ||
                  index >= (a.unified ? 6 : 1)
                )
                  throw Error("Too many tool calls in one response.");
                const call = (a.calls[index] ??= {
                  type: "function",
                  function: { name: "", arguments: "" },
                });
                if (part.id) call.id = part.id;
                call.function.name += part.function?.name || "";
                call.function.arguments += part.function?.arguments || "";
              }
            }
          }
        }
      }
    } finally {
      reader.cancel().catch(() => {});
    }
  } finally {
    a.elapsed = clock() - start;
  }
}

// A second frame gives the browser a paint opportunity. Never hang in a hidden tab.
function waitForFrame() {
  return new Promise((resolve) => {
    let frame;
    const finish = (value) => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(false), 500);
    if (document.hidden) return finish(false);
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => finish(!document.hidden));
    });
  });
}
