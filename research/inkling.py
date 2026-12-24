"""Compare LM Studio chat with Inkling-specific answer prefill. Never executes edits."""
import http.client
import json
import os
import random
import statistics
import sys
import time
from pathlib import Path

import benchmark as b

CONTEXT = """Return one compact JSON edit only. No prose or values.
Widgets: 1 Total spend, 2 Purchase orders, 3 On-time delivery, 4 Monthly spend line, 5 Spend by category donut, 6 Supplier watchlist. Grid 12 columns.
T is bar, line or donut. Datasets: spending by month or workouts by day. Clustered bars use type grouped. Unknown widget or unsupported request: clarify.
"""
OBJECT = """Examples: {"op":"remove","id":2} {"op":"resize","id":3,"width":12} {"op":"update","id":5,"type":"line"} {"op":"add","type":"line","metric":"spending","by":"month"} {"op":"clarify"}"""
ARRAY = """Forms: ["remove",id] ["resize",id,width] ["update",id,"T"] ["add","T","metric","by"] ["clarify"]. Use numeric ids and widths."""
CASES = b.CASES + [
    ("I want a chart with clustered data of workouts",
     dict(op="add", type="grouped", metric="workouts", by="day")),
    ("Remove widget 99", dict(op="clarify")),
    ("Give the supplier watchlist the entire row", dict(op="resize", id=6, width=12)),
    ("Show the category breakdown as a line chart", dict(op="update", id=5, type="line")),
]


CATALOG = """Choose one dashboard edit. Output only compact JSON.
Existing IDs: 1 Total spend, 2 Purchase orders, 3 On-time delivery, 4 Monthly spending trend (line), 5 Spending by category (donut), 6 Supplier watchlist. Grid 12 columns.
For edits, check ID exists. If outside 1-6 return clarify.
New chart defaults: spending/month, workouts/day. Types: bar, line, donut, grouped (clustered chart). Use defaults for omitted grouping.
"""


GUIDED = """Return exactly one JSON array, never an object.
Existing IDs: 1 Total spend, 2 Purchase orders, 3 On-time delivery, 4 Monthly spending trend (line), 5 Spending by category (donut), 6 Supplier watchlist. Grid 12 columns.
If ID is outside 1-6 output ["clarify"].
Chart types: bar, line, donut, grouped (clustered). Metrics: spending defaults to month, workouts defaults to day.
"""


def run(model, mode, query, expected, context=CONTEXT):
    prefix = "[" if mode in ("prefix-array", "bounded-array") else ""
    suffix = "]" if mode == "bounded-array" else ""
    compact = mode.endswith("array")
    system = context + (ARRAY if compact else OBJECT)
    target = list(expected.values()) if compact else expected
    body = dict(model=model, temperature=0, max_tokens=128, stream=False)
    path = "/v1/chat/completions" if mode.startswith("chat") else "/v1/completions"
    if mode.startswith("chat"):
        body.update(messages=[dict(role="system", content=system),
                              dict(role="user", content=query)], reasoning_effort="none")
    else:
        # Inkling GGUF template, ending at the assistant text channel.
        if "<|" in query:
            raise ValueError("Unexpected template token")
        body.update(prompt=(
            f"<|message_system|><|content_text|>{system}<|end_message|>"
            "<|message_system|><|content_text|>Thinking effort level: 0<|end_message|>"
            f"<|message_user|><|content_text|>{query}<|end_message|>"
            "<|message_model|><|content_text|>" + prefix), stop=[suffix or "<|end_message|>"])
    headers = {"Content-Type": "application/json"}
    if os.getenv("LM_API_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["LM_API_TOKEN"]
    conn = http.client.HTTPConnection("127.0.0.1", 1234, timeout=60)
    start = time.perf_counter()
    try:
        conn.request("POST", path, json.dumps(body), headers)
        response = conn.getresponse()
        data = json.load(response)
        elapsed = round(1000 * (time.perf_counter() - start))
        if response.status != 200:
            raise RuntimeError(data.get("error"))
    finally:
        conn.close()
    choice = data["choices"][0]
    raw = choice["message"]["content"] if mode.startswith("chat") else choice["text"]
    try:
        parsed = json.loads(prefix + raw + suffix)
    except (ValueError, TypeError):
        parsed = None
    correct = choice["finish_reason"] == "stop" and (
        json.dumps(parsed, sort_keys=True) == json.dumps(target, sort_keys=True))
    return dict(mode=mode, query=query, expected=target, prefix=prefix, suffix=suffix,
                raw=raw, correct=correct,
                finish=choice["finish_reason"], usage=data["usage"], ms=elapsed)


if __name__ == "__main__":
    model = next(m["id"] for m in json.loads(b"".join(b.request()))["data"]
                 if m["id"].endswith("/inkling-2-mini"))
    rng = random.Random(42)
    modes = ["chat", "object", "array"]
    context = CONTEXT
    if "--catalog" in sys.argv:
        context = CATALOG
        modes = ["chat", "chat-array", "array"]
    if "--guided" in sys.argv:
        context = GUIDED
        modes = ["prefix-array"]
    if "--bounded" in sys.argv:
        modes = ["chat", "bounded-array"]
    rows = []
    with Path(sys.argv[1]).open("x", encoding="utf-8") as output:
        for repeat in range(3):
            order = [(mode, case) for mode in modes for case in CASES]
            rng.shuffle(order)
            for mode, case in order:
                row = run(model, mode, *case, context=GUIDED if mode == "bounded-array" else context)
                rows.append(row)
                if not row["correct"]:
                    print(mode, case[0], repr(row["raw"])[:120], flush=True)
        json.dump(dict(model=model, context=context, bounded_context=GUIDED, object_format=OBJECT,
                       array_format=ARRAY, runs=rows), output, indent=2)
    for mode in modes:
        subset = [r for r in rows if r["mode"] == mode]
        print(mode, sum(r["correct"] for r in subset), "/", len(subset),
              statistics.median(r["usage"]["completion_tokens"] for r in subset),
              statistics.median(r["ms"] for r in subset))
