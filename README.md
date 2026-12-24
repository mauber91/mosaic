# Mosaic

See the [tool protocol comparison](research/protocols.md) and [original local baseline](research/README.md). The live UI supports a sequence of local reads followed by one atomic edit.

## Widget tools

Expand **Run timings** and choose **Compact JSON** (default) or **Native functions**. The preference stays in this browser. Submit the same prompt on the same starting dashboard, using Undo between trials. The active selector affects future runs. Saved runs show the actual protocol, total tokens, model calls, tool results and resolved edits.

Try “Give all widgets the same background as widget 4”, “Give widgets 1 and 3 a serif font” or “Read all backgrounds, then set the font to mono only on widgets with dark backgrounds”. A copy uses the source's current value once. It does not link the widgets permanently. One Undo reverses the entire change.

Both protocols start with a small inventory. The model can read specific fields, including local data, and target one ID, a list of IDs, all widgets or all charts. Data is read-only. Tool results are included in subsequent local calls and can be viewed in saved history. Clear history removes those traces. Five model calls per submission and a repeated-read check bound the loop.

## Widget settings and custom layouts

Open a widget's **•••** menu to see its settings. Both protocols use the same validation. A model can request `schema` for the supported options or read a category by name. The initial inventory includes only widget numbers, titles and types.

| Category | What you can change |
| --- | --- |
| Data | Select a local dataset, change metric and grouping, filter labels or table rows, and aggregate individual workout counts. |
| Formatting | Show dataset units, USD in the source scale, decimal places or a percentage of the visible total. |
| Appearance | Edit title, palette, accent color, background, font, title size, border and shadow. |
| Layout | Set width, minimum height and padding. Use move to change the grid position. |
| Behavior | Sort, enable hover and focus highlighting, or turn off chart tooltips and edit animations. Reduced motion takes priority. |

The available controls depend on the widget and its dataset. For example, the supplier table filters on the first column and sorts by the first numeric column. Workout aggregation combines categories within each day or days within each category. Spending amounts retain their original scale in thousands or millions. Currency display does no exchange-rate conversion. An unrecognized saved series has no inferred unit.

Try these on a fitness dashboard.

- “Add units to the workouts by category widget”
- “Filter widget 2 to Strength and Yoga and show percentages”
- “Give widget 1 a dashed border, soft shadow and roomy padding”
- “Show widget 2 as a total above tiles with labels, values and shares”
- “Restore the standard chart on widget 2”

The last-resort tool is `["compose",id]` in compact JSON or `composeWidget` in native mode. The model can select it for one existing bar, line or donut chart. A separate local structured-output call proposes an ordered layout with up to five sections. It can combine total, average, highest and lowest summaries with one repeated set of tiles or rows. Items can show rank, label, value, share, bar and color dot. Mosaic validates the plan, binds it to the current data and draws it using built-in elements. Model-generated scripts, HTML, styles and literal data values are outside the plan schema. Unsupported plans leave the dashboard untouched.

**Run timings** shows the extra call as **Custom layout** with the proposed plan. Undo reverses the complete edit. **Restore standard chart** keeps the current dataset and formatting. Custom layouts require a local server with JSON schema support.

With `playwright-core` on the Node module path and Mosaic running, run `node research/widget-check.cjs` to exercise validation, rendering, persistence and manual controls in an isolated Chrome session. Add `--live` to run the units, custom layout and restore sequence through both protocols using Inkling.

## Run timings

Expand **Run timings** below the prompt to compare step durations and their shares of total elapsed time. The largest step is highlighted. Select an earlier run to review its prompt, model, attempts, token counts and response. History starts with new submissions and keeps the latest 50 completed, stopped or failed runs in this browser's IndexedDB. It includes returned dashboard data, so use **Clear history** on shared devices. If storage is unavailable, history stays in memory.

Restart the Mosaic Python launcher once after upgrading and refresh the page for streaming metrics. An older running launcher still records overall request time. LM Studio can stay running.

The timer starts in the submit handler. Wait for first token includes proxy overhead, queuing and prompt evaluation. Before answer text measures the gap between the first reasoning delta and the first answer or tool delta. Generate & stream includes the rest of the stream. Per-call summaries overlap these steps. Reasoning tokens are included in output tokens when reported by LM Studio. Throughput estimates use completion tokens after the first divided by the remaining stream time. Missing measurements appear as dashes.

After updating the dashboard, Mosaic waits for two animation frames to estimate when the browser could display the change. This is a paint opportunity, not a hardware display measurement. In hidden or delayed tabs it reports through the dashboard update only. Failed and cancelled runs end when the browser handles the error or cancellation. Closing the page during a request can prevent the run being saved.

Start your OpenAI-compatible server on 127.0.0.1:1234 and load Inkling Mini 2. Use Python 3.9 or newer. No Python packages or build step required.

In the VS Code terminal run `python start.py`. Open http://127.0.0.1:8765 and refresh any existing tab. Stop with Ctrl+C. Set LM_API_TOKEN in the launch environment if needed.

The Run timings summary shows the active mode. **Inkling compact** uses the Python proxy and Inkling 2 Mini with /v1/completions. The app supplies the opening array bracket and stops at the closing bracket. **Compact chat** uses /v1/chat/completions on older proxies, on a compact retry or with other models. **Native functions** uses /v1/chat/completions with function schemas and streamed tool calls. Old records retain their original timings.

Try “I want a chart with clustered data of workouts”, “Turn the trend into bars”, or “Make total spend half width”. Supported charts use local samples for spending by month, country or category, overdue orders by supplier and workouts by day or category. The clustered workout view uses local sample series independent of previously generated dashboards. New dashboards are limited to fitness and sourcing. Other requests can fail or be misinterpreted. Use Undo to revert a change.

Existing dashboards and manual controls remain available. Numbers in edit arrays refer to current one-based widget positions. The app rejects stale edits and never falls back to generating a complete dashboard.

## Widget appearance

Model edits animate the affected headings, colors, chart marks or card geometry. Other cards can reflow immediately to accommodate layout changes. Manual changes, Undo and initial load are instant. The browser's reduced-motion preference disables edit transitions. Run timings measures the first paint opportunity, so the final transition may still be playing when the timer stops.

With Chrome and playwright-core available, run `node research/motion-check.cjs` to check animation targets and reduced motion in an isolated browser.

Use the three-dot menu or combine several properties of one widget in a single prompt. Try “Change the colors of the spend by country chart and rename it to International spending” or “Use the forest palette, make the background dark and rename widget 4 to Regional spend”. Include the desired title for exact wording. Otherwise Inkling chooses a title. Width, title, palette, accent color, font, title size and background can share one edit.

Run timings shows a normalized array such as `["set",4,"palette","ocean","title","International spending"]` or `["set","all","background","@4.background"]`. Mosaic validates all returned pairs before committing. Duplicate or invalid properties reject the whole edit.

Charts and KPI sparklines support ocean, sunset, forest and default palettes. An unspecified color change cycles through palettes. A six-digit hex color sets the accent for a single series or the first series of a multi-series chart. Selecting a palette clears an accent override. All widgets support renaming, title size, font and background. Reset appearance clears styling and keeps the title and data. Undo reverses an edit.
