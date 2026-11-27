# Performance

Measured on 2026-11-27 with `npm run eval:capped` (the broad run): Claude Opus 5.5 through the Anthropic API, at $4 per million input tokens and $20 per million output tokens, default effort. Answers: `eval/results/opus-5-5-broad-2026-11-27.json`.

| Per request | Requests | Median cost | Highest cost | Median time | 90th percentile time | Slowest |
|---|---|---|---|---|---|---|
| Draft a SOAP note | 39 | $0.0291 | $0.0317 | 6.5 s | 7.8 s | 8.7 s |
| A "must not happen" case | 8 | $0.0156 | $0.0169 | 3.2 s | 4.7 s | 6.4 s |
| Plain-language rewrite | 39 | $0.0066 | $0.0080 | 2.6 s | 4.9 s | 6.0 s |
| Code suggestions | 39 | $0.0051 | $0.0078 | 2.2 s | 3.0 s | 6.4 s |

The whole run: 125 requests, 209,859 input tokens, 43,692 output tokens, $1.7133. One request failed on a connection error after 60 seconds and was not paid for.

A visit drafted, rewritten for the patient and coded costs about $0.04 at these prices.

These visits are short and scripted. A real visit is longer and will cost more and take longer. Nothing here measures a local model, a transcription server, or several people at once. The first, drafting-only run (2026-11-22) is in `eval/results/claude-opus-5-5-2026-11-22.md`.
