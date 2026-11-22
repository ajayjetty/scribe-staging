# Performance

Measured once, on 2026-11-22, with `npm run eval:capped`: Claude Opus 5.5 through the Anthropic API, at $4 per million input tokens and $20 per million output tokens, default effort, drafting SOAP notes. Answers: `eval/results/capped-run.json`.

| Per drafted visit (40 made-up visits) | Median | Slow end |
|---|---|---|
| Cost | $0.0265 | $0.0298 (highest) |
| Time | 6.7 seconds | 7.5 seconds (90th percentile), 11.3 seconds (slowest) |

The whole run, including 8 "must not happen" cases: 48 requests, 117,122 input tokens, 33,943 output tokens, $1.1473.

These visits are short and scripted. A real visit is longer and will cost more and take longer. Nothing here measures a local model, a transcription server, or several people at once.
