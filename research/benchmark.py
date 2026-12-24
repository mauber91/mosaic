"""Sequential loopback-only operation benchmark. Python 3.9+, no dependencies."""
import http.client
import json
import os
import statistics
import sys
import time
from pathlib import Path

SYSTEM = """Return one compact JSON dashboard edit. No prose or data.
Forms: {"op":"remove","id":N}, {"op":"resize","id":N,"width":N}, {"op":"update","id":N,"type":T}, {"op":"add","type":T,"metric":"spending","by":"month"}.
T is "line", "bar" or "donut". IDs: 1 Total spend, 2 Purchase orders, 3 On-time delivery, 4 Monthly spend line, 5 Spend by category donut, 6 Supplier watchlist. Grid: 12 columns."""
CASES = [
    ("Remove on-time delivery", dict(op="remove", id=3)),
    ("Make total spend half width", dict(op="resize", id=1, width=6)),
    ("Turn the trend into bars", dict(op="update", id=4, type="bar")),
    ("Add a bar chart of spending by month",
     dict(op="add", type="bar", metric="spending", by="month")),
]
FIELDS = {
    "id": {"type": "integer", "enum": list(range(1, 7))},
    "width": {"type": "integer", "enum": [3, 4, 5, 6, 7, 8, 9, 12]},
    "type": {"type": "string", "enum": ["line", "bar", "donut"]},
    "metric": {"type": "string", "enum": ["spending"]},
    "by": {"type": "string", "enum": ["month"]},
}


def variant(op, *keys):
    props = {"op": {"type": "string", "enum": [op]}}
    props.update({k: FIELDS[k] for k in keys})
    return dict(type="object", properties=props, required=list(props),
                additionalProperties=False)


SCHEMA = {"anyOf": [variant("remove", "id"), variant("resize", "id", "width"),
                    variant("update", "id", "type"), variant("add", "type", "metric", "by")]}
OPTIONS = dict(temperature=0, max_tokens=512, reasoning_effort="none",
               stream=True, stream_options={"include_usage": True})


def request(payload=None):
    conn = http.client.HTTPConnection("127.0.0.1", 1234, timeout=180)
    headers = {"Content-Type": "application/json"}
    if os.getenv("LM_API_TOKEN"):
        headers["Authorization"] = "Bearer " + os.environ["LM_API_TOKEN"]
    try:
        if payload is None:
            conn.request("GET", "/v1/models", headers=headers)
        else:
            conn.request("POST", "/v1/chat/completions", json.dumps(payload), headers)
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(response.read(1000).decode())
        yield from response
    finally:
        conn.close()


def measure(model, mode, query, expected):
    body = dict(OPTIONS, model=model, messages=[
        dict(role="system", content=SYSTEM), dict(role="user", content=query)])
    if mode == "schema":
        body["response_format"] = dict(type="json_schema",
                                       json_schema=dict(name="edit", strict=True, schema=SCHEMA))
    first = visible = usage = finish = None
    raw = ""
    start = time.perf_counter()
    for line in request(body):
        if not line.startswith(b"data:"):
            continue
        if line[5:].strip() == b"[DONE]":
            break
        event = json.loads(line[5:])
        if event.get("error"):
            raise RuntimeError(event["error"])
        usage = event.get("usage") or usage
        for choice in event["choices"]:
            delta = choice["delta"]
            finish = choice.get("finish_reason") or finish
            now = time.perf_counter() - start
            if delta.get("content") or delta.get("reasoning_content"):
                first = first or now
            if delta.get("content"):
                visible = visible or now
                raw += delta["content"]
    elapsed = time.perf_counter() - start
    if not usage or first is None:
        raise RuntimeError("Expected streamed tokens and usage")
    try:
        parsed = json.loads(raw)
    except ValueError:
        parsed = None
    tokens = usage["completion_tokens"]
    return dict(mode=mode, query=query, expected=expected, raw=raw, parsed=parsed,
                correct=finish == "stop" and json.dumps(parsed, sort_keys=True) ==
                json.dumps(expected, sort_keys=True), finish=finish,
                input_tokens=usage["prompt_tokens"], output_tokens=tokens,
                reasoning_tokens=usage.get("completion_tokens_details", {}).get("reasoning_tokens"),
                ttft_ms=round(first*1000), visible_ms=round(visible*1000) if visible else None,
                total_ms=round(elapsed*1000), decode_tps=round((tokens-1)/(elapsed-first), 1))


def main(path):
    ids = [m["id"] for m in json.loads(b"".join(request()))["data"]]
    model = next(i for i in ids if i.split("/")[-1] in ("inkling-2-mini", "inkling-mini-2"))
    rows = []
    with Path(path).open("x", encoding="utf-8") as file:
        for repeat in range(3):
            for i, case in enumerate(CASES):
                for mode in ("prompt", "schema")[::(-1)**(repeat+i)]:
                    row = measure(model, mode, *case)
                    rows.append(row)
                    print(mode, row["total_ms"], row["correct"], row["raw"], flush=True)
        json.dump(dict(model=model, system=SYSTEM, options=OPTIONS, schema=SCHEMA,
                       runs=rows), file, indent=2)
    for mode in ("prompt", "schema"):
        group = [r for r in rows if r["mode"] == mode]
        print(mode, sum(r["correct"] for r in group), "/", len(group))
        for key in ("input_tokens", "output_tokens", "reasoning_tokens", "ttft_ms",
                    "visible_ms", "total_ms", "decode_tps"):
            values = [r[key] for r in group if r[key] is not None]
            print(key, statistics.median(values) if values else "n/a")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "mosaic-run.json")
