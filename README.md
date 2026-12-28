# Mosaic

See the [tool protocol comparison](research/protocols.md) and [original local baseline](research/README.md). The live UI supports a sequence of local reads followed by one atomic edit.

## Run from the VS Code terminal

Install Node.js 22+ and Python 3.9+. Start LM Studio on port 1234. From the project root, run `npm ci` once after cloning or when dependencies change. Run `npm start` to compile TypeScript and serve [Mosaic](http://127.0.0.1:8765/). Stop with Ctrl+C. You can also use `python start.py` directly after building.

For development, leave `npm run watch` running in a second terminal and refresh the browser after a successful build. Run `npm run typecheck` for diagnostics without writing files. With the server running and Chrome installed, `npm test` builds and runs the browser checks. Use `node research/routing-check.cjs hybrid` to test the live models.

### Source layout

- `src/main.ts` handles startup and prompt submission. Shared interfaces live in `src/types.d.ts`.
- `src/ai/` handles model discovery, Julia decisions, planning, tool calls and streaming.
- `src/core/` holds dashboard state, validation, edits and styling.
- `src/data/` manages sample datasets, queries and widget settings.
- `src/charts/` renders charts, custom layouts and sandboxed interactive components.
- `src/ui/` manages the editor, cards, history, timings, suggestions and speech.

The browser files share a script scope. `tsconfig.json` defines their initialization order. TypeScript emits a single generated `planner.js` at the existing server URL. Edit the TypeScript sources and keep HTML and CSS in `index.html`.

## Optional MOBIUS experiment

The existing Hybrid mode still uses the loaded LM Studio decision model, typically Julia. The two MOBIUS modes use a separate local server. Mosaic does not download weights or launch that service.

1. Follow the [MOBIUS INT4 serving instructions](https://huggingface.co/vllm-sr/mobius-1-flash-INT4). The expected interface is `POST http://127.0.0.1:8100/v1/decisions` with `state` and `questions`. For another local port, set `$env:MOSAIC_MOBIUS_PORT = "8101"` before starting Mosaic.
2. Restart Mosaic with `npm start` to load the Python proxy route. Refresh the page and open **Run timings → Protocol**.
3. Select **MOBIUS + chat** to try the decision model first. **MOBIUS only** disables chat fallback for isolated measurement. The latter leaves the dashboard unchanged if the service is unavailable or defers.
4. On the sourcing dashboard, try “Make the monthly spend chart dark, use the ocean palette and show only March through June.”

One request asks about intent, target, background, palette, font, title size, width, chart type and month endpoints. It includes the prompt and widget inventory, without the underlying rows. A single shared preset edit can affect one widget, all widgets or all charts. A chart conversion requires one target. A month range requires matching labels. The app checks every answer, including unchanged fields, against an initial 0.85 probability threshold. Ambiguous answers, unsupported requests, timeouts and invalid commands defer the whole prompt to the selected chat model in mixed mode. Run timings records the answers and fallback reason. The threshold and 4.5-second timeout are initial settings pending live evaluation.

When Julia, the chat model and MOBIUS are running, use `npm run compare` in a second terminal. This uses fresh Chrome storage and compares eight structured prompts across Hybrid, MOBIUS + chat, MOBIUS only and Compact JSON. The report lists the discovered LM Studio models, elapsed time, correct results, fallbacks and deferrals. A deferral counts as an incomplete task for standalone scoring. The command exits nonzero for any incomplete or incorrect case.

## Explore data and build dashboards

Run `python start.py` in the VS Code terminal. Use `python start.py --no-browser` to keep the current tab. Stop the server with Ctrl+C. If you have an older launcher running, restart it once to serve the JavaScript files and refresh the page.

Click **Sample data ↗** beside the dashboard title to inspect each dataset, its units and up to five example rows. The catalog includes the supplier watchlist, workout counts, monthly spend, spend by country, category shares and the sourcing snapshot. Each is independent. For example, the country and month totals cannot tell you how much Mexico spent in June.

Try these prompts in Compact JSON, Native functions or Hybrid.

- “Rank suppliers by overdue rate”
- “Show a KPI with total weekend workouts”
- “Show the top two workout categories on weekdays”
- “Create a heatmap of workouts by day and category”
- “Show a scatter plot of open orders vs overdue orders by supplier”
- “Build a supplier risk dashboard”

The selected chat model can inspect metadata and example rows, preview an aggregate, add a widget, replace an explicitly requested widget, or create a dashboard with up to 48 widgets. One Undo reverses the entire change. If the model asks for clarification, the current dashboard stays in place.

The chat model sees one tool set for editing widgets, composing layouts, querying data and building dashboards. Every turn includes the current widget inventory and dataset catalog with field names and units. The model chooses which tools to call. It can check row counts via `listDatasets`, read labels via `getProperties`, inspect a dataset via `describeDataset` or `sampleData`, preview calculations via `queryData`, then apply one validated edit or ask for clarification. A typical compact response looks like this.

```json
["createWidget",{"widgets":[{"title":"Overdue rate by supplier","view":"bar","source":"watchlist","group":"supplier","value":"pct(overdue,open_orders)","sort":"desc"}]}]
```

`createWidget` accepts one or more entries in `widgets`. Try “Show one chart for strength workouts per day and another chart for cardio workouts per day.” Each entry runs its own query. Mosaic validates the entire batch before adding it, and one Undo removes the batch. The dashboard holds up to 48 widgets. An explicit replacement takes one entry and an `id`.

JavaScript evaluates the query against local samples. Filters run before grouping. Measures include sum, average, min, max, row count, percentage of two sums, ratio and difference. Ranking and limits apply after aggregation. The original query is stored with the widget and recalculated on reload. Open **••• → Data** to inspect it. A generated widget can be replaced to change its query. The app checks field names, units, visualization bindings and some explicit conditions, including known country names and weekend filters. Natural language interpretation can still be wrong. Inspect the resolved plan and rows in **Run timings**.

Standard KPIs, tables, bar, line and donut charts use Mosaic components. Heatmaps, scatter and bubble plots, histograms, grouped and stacked bars, areas, layered charts and custom mark/field mappings use [Vega-Lite](https://vega.github.io/vega-lite/). Tap or focus a mark to read its values. Mosaic constructs the specification from validated fields. The model cannot supply external datasets, scripts or arbitrary visualization code. The local bundles in `vendor/` are the npm browser distributions of Vega 6.4.5 and Vega-Lite 6.5.0 with their licenses. No CDN or database is required.

Run `node research/data-check.cjs` with `playwright-core` available for browser tests with simulated responses. Add `--live` to use the selected local model and optionally set `MOSAIC_TEST_URL` to test the Tailscale origin.

## Widget tools

Expand **Run timings** and choose **Compact JSON** (default) or **Native functions**. The preference stays in this browser. Submit the same prompt on the same starting dashboard, using Undo between trials. The active selector affects future runs. Saved runs show the actual protocol, total tokens, model calls, tool results and resolved edits.

Try “Give all widgets the same background as widget 4”, “Give widgets 1 and 3 a serif font” or “Read all backgrounds, then set the font to mono only on widgets with dark backgrounds”. A copy uses the source's current value once. It does not link the widgets permanently. One Undo reverses the entire change.

Both protocols can target one ID, a list of IDs, all widgets or all charts. Data is read-only. Tool results are included in subsequent local calls and can be viewed in saved history. Clear history removes those traces. The chat model gets up to eight planning turns with two possible repairs. A custom design can add a structured layout or component call. Hybrid may also make one decision request. Native calls can batch independent reads.

Run `node research/routing-check.cjs` with Playwright available and the local server running to compare live Hybrid and Native requests in an isolated browser. Pass `hybrid`, `compact` or `native` to select a protocol.

## Voice input

Press and hold **Hold to speak** (or hold Space or Enter with the button focused) in a browser that supports Web Speech recognition, such as Chrome on desktop or Safari on iPhone. With **Send after speaking** checked, Mosaic submits the final transcript when you release the button. Clear the checkbox to review or edit the transcript first. Voice prompts use the same protocol and run history as typed prompts. Your browser may send audio to its recognition service. [Web Speech API documentation](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition)

## Tailscale access

Run Mosaic from your VS Code terminal with the PC’s Tailscale DNS name configured. The Python server and LM Studio still listen on loopback.

```powershell
$mosaicTailnet = tailscale status --json | ConvertFrom-Json
$env:MOSAIC_TAILSCALE_HOST = $mosaicTailnet.Self.DNSName.TrimEnd('.')
tailscale serve --bg http://127.0.0.1:8765
python start.py
```

Open the HTTPS address printed by Tailscale on a device connected to the same tailnet. To remove the HTTPS proxy created by the command above, use `tailscale serve --https=443 off`.

## Hybrid mode

Select **Hybrid (experimental)** under **Run timings → Protocol**. Mosaic discovers loaded decision models through LM Studio's model catalog and uses the first available one. Refresh the page or use **Refresh models** after loading or unloading a model. Restart the Python server from your terminal once to enable the new routes.

Hybrid can handle single edits such as applying or copying a background, showing units or percentages, sorting, changing a chart type, resizing to full or half width, and toggling tooltips. The decision model chooses from complete edits tied to current widgets. Mosaic requires a probability of at least 85% and a lead of at least 20 percentage points over the next choice before validating and applying the edit. These experimental cutoffs can behave differently across models.

If no decision model is loaded, the request needs more flexibility, or the decision is uncertain or fails, Mosaic uses the selected chat model. Inkling uses its compact prompt and other chat models use compact JSON over chat completions. Run timings shows the decision response and any fallback. See [LM Studio's System One API](https://lmstudio.ai/docs/developer/jev-compat/systemone).

Run `node research/hybrid-check.cjs` with Playwright available to test fallback and validation. Add `--live` to use the local server and its loaded models.

## Widget settings and custom layouts

Open a widget's **•••** menu to see its settings. All modes use the same validation. A model can request `schema` for the supported options or read a category by name. The initial inventory includes only widget numbers, titles and types.

| Category | What you can change |
| --- | --- |
| Data | Select a local dataset, change metric and grouping, filter labels or table rows, and aggregate individual workout counts. |
| Formatting | Show dataset units, USD in the source scale, decimal places or a percentage of the visible total. |
| Appearance | Edit title, palette, accent color, background, font, title size, border and shadow. Backgrounds accept presets or any six-digit hex color. |
| Layout | Set width, minimum height and padding. Use move to change the grid position. |
| Behavior | Sort, enable hover and focus highlighting, or turn off chart tooltips and edit animations. Reduced motion takes priority. |

The available controls depend on the widget and its dataset. For example, the supplier table filters on the first column and sorts by the first numeric column. Workout aggregation combines categories within each day or days within each category. Spending amounts retain their original scale in thousands or millions. Currency display does no exchange-rate conversion. An unrecognized saved series has no inferred unit.

Try these on a fitness dashboard.

- “Add units to the workouts by category widget”
- “Filter widget 2 to Strength and Yoga and show percentages”
- “Give widget 1 a dashed border, soft shadow and roomy padding”
- “Show widget 2 as a total above tiles with labels, values and shares”
- “Restore the standard chart on widget 2”

The layout tool is `["compose",id]` in compact JSON or `composeWidget` in native mode. The model can select it for one existing bar, line or donut chart. A separate local structured-output call proposes an ordered layout with up to eight sections. It can combine total, average, median, range, highest and lowest summaries with one repeated set of tiles or rows. Items can show rank, label, value, share, bar and color dot. Mosaic validates the plan, binds it to the current data and draws it using built-in elements. Model-generated scripts, HTML, styles and literal data values are outside the plan schema. Unsupported plans leave the dashboard untouched.

Mosaic treats layout suggestions and inferred chart preferences as guidance. A possible missed rename, color change or chart choice appears as a warning. Dataset fields, explicit filters, numeric targets and destructive actions still have validation checks. Widths span 1–12 columns, decimal precision ranges from 0 to 10, and custom palettes can use 2–16 comma-separated hex colors. Padding and corner radius accept 0–64 pixels. Vega views can bind shape, opacity, detail and offsets, and line and area charts can select interpolation.

For interactive designs, try “Turn widget 4 into an interactive explorer with a search box and a minimum value slider” on the sourcing dashboard. The planner can use `["component",id]` or `designComponent` directly. An empty layout proposal also escalates to this tool. Mosaic previews a validated combination of controls, summaries, cards, columns and rows for an existing bar, line or donut. A sandboxed iframe runs only the built-in renderer with the displayed data. Filters inside the frame are temporary. Choose **Apply** to save the design or **Discard** to keep the original. Review time appears separately in Run timings and counts toward elapsed time.

**History** saves the previous dashboard before an edit, Undo or restore. Up to 30 snapshots are stored in the current browser, subject to storage limits. They include local widget data and are separate from run history.

**Run timings** shows the extra call as **Custom layout** with the proposed plan. Undo reverses the complete edit. **Restore standard chart** keeps the current dataset and formatting. Custom layouts require a local server with JSON schema support.

With `playwright-core` on the Node module path and Mosaic running, run `node research/widget-check.cjs` to exercise validation, rendering, persistence and manual controls in an isolated Chrome session. Add `--live` to run the units, custom layout and restore sequence through both protocols using Inkling.

## Run timings

Expand **Run timings** below the prompt to compare routing, model generation, tool selection, query execution and rendering. The largest step is highlighted. Select an earlier run to review its prompt, model, attempts, token counts and response. History starts with new submissions and keeps the latest 50 runs in this browser's IndexedDB. It includes returned dashboard data, so use **Clear history** on shared devices. If storage is unavailable, history stays in memory.

Restart the Mosaic Python launcher once after upgrading and refresh the page for streaming metrics. An older running launcher still records overall request time. LM Studio can stay running.

The timer starts in the submit handler. Wait for first token includes proxy overhead, queuing and prompt evaluation. Before answer text measures the gap between the first reasoning delta and the first answer or tool delta. Generate & stream includes the rest of the stream. Per-call summaries overlap these steps. Reasoning tokens are included in output tokens when reported by LM Studio. Throughput estimates use completion tokens after the first divided by the remaining stream time. Missing measurements appear as dashes.

After updating the dashboard, Mosaic waits for two animation frames to estimate when the browser could display the change. This is a paint opportunity, not a hardware display measurement. In hidden or delayed tabs it reports through the dashboard update only. Failed and cancelled runs end when the browser handles the error or cancellation. Closing the page during a request can prevent the run being saved.

Start your OpenAI-compatible server on 127.0.0.1:1234 and load Inkling Mini 2. Use Python 3.9 or newer. The server uses the Python standard library.

In the VS Code terminal run `python start.py`. Open http://127.0.0.1:8765 and refresh any existing tab. Stop with Ctrl+C. Set LM_API_TOKEN in the launch environment if needed.

The Run timings summary shows the active mode. **Inkling compact** uses the Python proxy and Inkling 2 Mini with /v1/completions. The app supplies the opening array bracket and allows nested arrays through the end of the message. **Compact chat** uses /v1/chat/completions on older proxies or with other models. **Native functions** uses /v1/chat/completions with function schemas and streamed tool calls. Old records retain their original timings.

Try “I want a chart with clustered data of workouts”, “Turn the trend into bars”, or “Make total spend half width”. Fitness and sourcing remain available as quick templates. Ask for a specific focus or combination of widgets to generate a custom dashboard.

Existing dashboards and manual controls remain available. Numbers in edit arrays refer to current one-based widget positions. The app rejects stale edits and validates a dashboard plan before applying it.

## Widget appearance

Model edits animate the affected headings, colors, chart marks or card geometry. Other cards can reflow immediately to accommodate layout changes. Manual changes, Undo and initial load are instant. The browser's reduced-motion preference disables edit transitions. Run timings measures the first paint opportunity, so the final transition may still be playing when the timer stops.

With Chrome and playwright-core available, run `node research/motion-check.cjs` to check animation targets and reduced motion in an isolated browser.

Use the three-dot menu or combine several properties of one widget in a single prompt. Try “Change the colors of the spend by country chart and rename it to International spending” or “Use the forest palette, make the background dark and rename widget 4 to Regional spend”. Include the desired title for exact wording. Otherwise Inkling chooses a title. Width, title, palette, accent color, font, title size and background can share one edit.

Run timings shows a normalized array such as `["set",4,"palette","ocean","title","International spending"]` or `["set","all","background","@4.background"]`. Mosaic validates all returned pairs before committing. Duplicate or invalid properties reject the whole edit.

Charts and KPI sparklines support ocean, sunset, forest and default palettes. An unspecified color change cycles through palettes. A six-digit hex color sets the accent for a single series or the first series of a multi-series chart. Selecting a palette clears an accent override. All widgets support renaming, title size, font and background. Reset appearance clears styling and keeps the title and data. Undo reverses an edit.
