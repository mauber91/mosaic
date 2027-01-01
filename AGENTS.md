# Mosaic research portal

Read [research.json](research.json) before research work. At each substantive milestone,
compare it with the latest verified evidence and update changed fields in the same commit.
Keep the root manifest valid JSON. It feeds the [research portal](https://mauber91.github.io/research/)
through the shared [six-hour batch](https://github.com/mauber91/pocs/blob/main/RESEARCH.md).
Edit this repository's manifest only. The generated index and website refresh automatically.

## Research evidence

For dashboard experiments, identify the model, routing mode, protocol, sample size and
timing definition. Separate correct edits from safe handling of invalid requests.
Report unintended edits and timeouts. Compare latency on matched workloads. Check
[the protocol study](research/protocols.md) and its underlying trials before reusing
numbers. New routing modes need their own measurements.

Keep the full methods and results in the project report. Write a short public summary
in the manifest, including important negative findings. Distinguish planned targets
from observed measurements. Never invent results or mark work complete based on inactivity.

## Manifest checklist

- Keep title, question, overview, phase and status accurate. Use Planned, Ongoing,
  Parked (deliberate pause), Completed or Archived. The portal derives Stale after
  14 days from Git activity. Never write Stale or a timestamp into the manifest.
- Use update for the latest verified finding and next for a concrete follow-up.
  Link the evidence through report, a tracked Markdown path relative to this root.
- Select zero to three figures. Reassess after each run. Lead with the most important
  finding, prefer recent verified results for comparable plots and keep an older
  baseline or failure only when it adds context. Avoid duplicate or superseded plots.
  Each figure needs a tracked relative path, descriptive alt text and a caption
  explaining the run and takeaway. Use PNG, JPEG, WebP, GIF or SVG.
- Run `python3 -m json.tool research.json` and verify report and image paths are tracked.
  With full sibling checkouts of pocs, mosaic and COLMo, run
  `(cd ../pocs && python3 .github/build-index.py --sources .. > /tmp/index.json)`
  and inspect the Mosaic entry before finishing.
