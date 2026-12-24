# Mosaic local baseline · 2026-12-24

## Follow-up experiment with Inkling answer prefill

Run `python -B research/inkling.py fresh.json --bounded` with Inkling loaded locally. Leave the shared LM Studio preset unchanged. The [paired trial](bounded.json) interleaves eight test cases three times per mode with a fixed shuffle, temperature 0, nonstreaming requests and a 128-token safety cap. Both modes return edits only. Timings cover the local HTTP round trip through response parsing, excluding UI work.

| Mode | Exact edits | Median generated tokens | Median time | Workout request |
|---|---:|---:|---:|---:|
| Chat JSON object | 24/24 | 45 | 560 ms | 58 tokens, 689 ms |
| Inkling text completion with array delimiters supplied locally | 24/24 | 9 | 257 ms | 18 tokens, 331 ms |

The second mode uses the local GGUF template, starts Inkling's answer with an opening bracket and stops at the first closing bracket. The client restores both delimiters and checks the entire parsed array against the expected edit. This is specific to flat arrays of controlled identifiers and integers. The endpoint reports total completion tokens without a reasoning breakdown. The change combines different prompts, endpoints and encoding, so it cannot isolate their individual contributions.

Earlier trials tested [unprefixed arrays](inkling.json), [catalog wording](catalog.json) and [opening bracket alone](guided.json). The last produced an extra closing bracket on one repeated case. Both final modes scored 7/8 on [fresh paraphrases](paraphrases.json), interpreting “Add monthly spending as bars” as modifying an existing chart. These synthetic tests assume a workout dataset and grouped chart capability. They do not add either to the UI. Validate operation shape, target, supported datasets and intent before applying any edits. Keep the general LM Studio settings independent of this experiment.

**Start with the edit protocol.** Rendering six widgets through layout took under 1 ms at the median. Even the fastest schema-backed edit took over 600 ms. Measure edit correctness and inference costs before replacing the renderer.

## Current build

The launchers run a dependency-free Python server. It serves index.html and forwards two allowlisted API routes to loopback, injecting LM_API_TOKEN when set. It buffers responses. The app uses plain JavaScript, CSS grid, SVG and HTML for KPI, line, bar, donut, table and note widgets. The lockfile has no dependencies and there is no package manifest.

The browser sends all state and requests a replacement dashboard with illustrative data. It normalizes results, retries invalid output once and rejects stale results after edits. Manual changes use array positions. State and model persist locally. Undo retains 30 snapshots and there is no redo. The live prompt still permits model-generated figures. Use fixtures for research until the operation path replaces it.

The only runtime change was accepting both word orders for Inkling 2 Mini discovery. In isolated Chrome, verified fresh selection, saved model preference, manual resize and undo.

## Measurements

GET /v1/models and chat completions worked at http://127.0.0.1:1234/v1. Local metadata reported thinkingmachines/inkling-2-mini, 26.4B, Q4_K_M, llama.cpp, 32,000 context. All requests stayed on loopback.

### Existing app

Used the page's system prompt, api helper, proxy and normalize function. To avoid generating dataset values, replaced each initial widget with a note retaining title and width, with note text “Placeholder”. Requested “Remove on-time delivery. Keep all other notes unchanged. No numerical data.” Temperature 0.1, default reasoning, 3,000 token cap, nonstreaming. Each input was 540 tokens.

| Run | Request ms | Output tokens | Reasoning tokens |
|---|---:|---:|---:|
| 1 | 16,102 | 1,814 | 1,612 |
| 2 | 6,633 | 774 | 572 |
| 3 | 9,812 | 1,135 | 933 |

All three normalized successfully. None exactly matched the normalized fixture with just widget 3 removed. The comparison did not capture which fields differed. Buffering prevents measuring upstream TTFT from the page.

Separately, in headless Chrome at 127.0.0.1:8765, rendered the original six widgets once to warm up and 30 times with unchanged state. Median synchronous render including storage was 0.4 ms, 0.9 ms including forced layout via body.offsetHeight, and 4.1 ms from start to next animation frame. Frame timing is display-dependent and does not confirm paint.

### Operation experiment

Run `python research/benchmark.py my-run.json` from the project root with a fresh filename. [Recorded runs](baseline.json) contain prompt, schema, raw visible responses, parsed objects, expectations and counters. The [harness](benchmark.py) bypasses the proxy to observe streaming. It never applies edits. All four cases share the same schema and metadata-only context. Three passes alternate mode order per case. Model already loaded, no retries, temperature 0, 512 token cap.

| Metric | Prompt only | JSON Schema |
|---|---:|---:|
| Exact matches | 12/12 | 12/12 |
| Median input tokens | 191 | 191 |
| Median output tokens | 96 | 96 |
| Median reasoning tokens | 67 | 67 |
| Median first token, ms | 90 | 90 |
| Median first visible content, ms | 703 | 676.5 |
| Median request, ms | 896 | 864 |
| Median estimated decode tokens/s | 119.5 | 123 |

TTFT starts at client request and includes reasoning. Visible timing ends at the first content delta. Decode rate uses server completion tokens minus one divided by seconds from first token to stream end. Totals may include framing. Every trial exceeded the 5–20 total output token goal despite requesting reasoning_effort=none. The endpoint rejected off.

| Schema edit | Median ms | Output tokens | Reasoning tokens |
|---|---:|---:|---:|
| Remove on-time delivery | 651 | 71 | 49 |
| Resize total spend to half | 871 | 96 | 68 |
| Turn trend into bars | 857 | 96 | 66 |
| Add monthly spending bars | 1,437 | 166 | 126 |

A conflict probe requested ID 99. Unconstrained output returned 99. A strict single-value enum returned 3. This demonstrates enforcement and a risk of substituting a valid but unintended target.

Only four distinct instructions were repeated. The first prompt run had 525 ms TTFT. Cache effects and order can explain the small timing gap. The full-state and operation tests differ in fixture, transport, prompt and decoding settings. They do not establish a causal speedup.

## Incremental migration

1. **Protect state first.** Capture current behavior in tests. Introduce TypeScript, Vite and Zod for a pure operation reducer alongside the current UI. Version storage, retain the original snapshot, assign stable IDs independent of order and preserve existing custom data locally. Build a registry for widget types, compatible metric/grouping pairs, defaults and local sample data. Reject invalid IDs, extra fields, impossible widths and unsupported combinations without mutation.
2. **Route manual edits through the reducer.** Add bounded undo and redo. Clear redo on new edits. Keep layout deterministic. Test preservation of unrelated widgets, reset, reload, reordering and the last-widget rule.
3. **Connect local inference and diagnostics.** Stream SSE through the existing proxy while retaining route, origin, authentication and size checks. Send only IDs, semantic labels and a compact catalog. Allow one strict operation or clarification, validate against current state and revision, then commit atomically. Never accept executable code, inline data or a fallback whole dashboard. Test move and replace before enabling compound edits. Add a collapsed panel for system prompt, raw visible output, parsed operation, token counts including reasoning, both first-token timings, throughput, total request time and render time. Keep traces in memory. Test cancellation, malformed streams, stale edits and unsupported requests.
4. **Migrate presentation in slices.** Keep the launcher and same-origin proxy serving a built bundle. Move the shell and one widget at a time to React. Use Zustand for shared history and selections if needed. Evaluate Tailwind, React Grid Layout and Recharts against responsive behavior, keyboard controls, drag persistence and redraw time.
5. **Expand evaluation.** Match transport and settings, separate cold and warm runs, randomize order and add held-out paraphrases, ambiguous references, unavailable metrics and multi-step edits. Track exact final state, unintended mutations, clarification rate, p50/p95 latency and total versus visible tokens. Test reasoning controls and shorter encodings before trying a sub-500M classifier or browser inference. Reuse the suite for routing and personalization experiments.
