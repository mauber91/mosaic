# Local tool comparison · 24 December 2026

**Keep Compact JSON as the default for Inkling 2 Mini.** It was faster in all 36 pairs. The two protocols applied every valid edit correctly. The only difference in task success involved handling a missing widget.

| Browser metric | Compact JSON | Native functions |
|---|---:|---:|
| Correct valid edits | 33/33 | 33/33 |
| Missing widget handled by clarification or validation | 3/3 | 2/3 |
| Unintended dashboard changes | 0 | 0 |
| Median submit to finish, all trials | 361.5 ms | 1,365 ms |
| Median submit to frame, valid prompts | 366 ms | 1,363 ms |
| Total model requests | 47 | 64 |
| Median input tokens per run, summed across calls | 476.5 | 3,347.5 |
| Median output tokens per run, summed across calls | 17 | 107 |

The original background prompt took 613 and 592 ms with compact commands, and 2,387 and 2,138 ms with native tools. Both correctly copied dark and light backgrounds. The compact path read one property and wrote all widgets. The native path made another read of the destinations. A paraphrase also exercised direct references. A separate final smoke check using Enter took 573 ms and 1.91 s respectively.

For “Delete widget 99 from my dashboard”, native calling listed widgets and then reached its 256-token cap twice. No widget was deleted. A safe validation rejection or clarification counts as successful handling, while an interrupted generation does not. The small number of distinct requests provides limited evidence about reliability outside this suite.

## Method

The [browser harness](protocols.cjs) runs the real page and local Python proxy with an isolated headless Chrome profile. Each mode starts from the same synthetic four-widget dashboard. The [first 24 pairs](protocols.json) repeat 12 requests with two fixture configurations. In the second, widget 4 changes from dark to light, widget 2 becomes dark, and the first spend value drops from 980 to 730. The [12 new phrasings](variants.json) use the first fixture. Order alternates within pairs. Each trial compares full state and Undo against independent expectations. Conditional cases must also read relevant fields. The last case requests a nonexistent ID.

The timer includes validation, local tool execution, model requests and two animation frames for applied changes. Error timing ends in the error handler. Both modes used the same loaded thinkingmachines/inkling-2-mini model at temperature zero and all inference stayed on loopback. Compact uses Inkling text prefill, a 96-token cap and a closing bracket stop sequence. Native uses required OpenAI-compatible function calls, schemas, 256 tokens and reasoning_effort none. Different prompt sizes, model reasoning, caching and extra reads all contribute. This measures the deployed paths together, not the isolated serialization cost. Suggested tasks were used during development. The extra phrasings were run separately.

## Reproduce

Start Mosaic with `python start.py` and load Inkling locally. With Chrome installed and playwright-core available to Node, run these commands from the project root. Output filenames must be new.

```powershell
node research/tools-check.cjs
node research/protocols.cjs fresh.json 2
node research/protocols.cjs fresh-variants.json 1 --variants
```

The [regression checks](tools-check.cjs) cover reference resolution, source defaults, batch rejection, selectors, persistence, native translation and Undo. Only the benchmark makes model requests.
