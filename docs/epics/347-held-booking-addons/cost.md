# Cost of epic 347-held-booking-addons

Units are tokens weighted by price, for comparing runs, not money.

| Metric | 347-held-booking-addons |
|---|---|
| Total, M units | 72.2 |
| Tasks | 6 |
| M units per task | 12.03 |
| Orchestrator share, % | — |
| Orchestrator cache read per turn, k | — |
| Turns per implementer run | 31 |
| Code reviews per task | 1.33 |

| Agent (model) | Runs | Turns per run | M units | Cache read per turn, k |
|---|---|---|---|---|
| implementer (sonnet) | 7 | 30 | 21.1 | 158 |
| diagram-conformance-reviewer (sonnet) | 8 | 15 | 13.4 | 112 |
| code-reviewer (sonnet) | 8 | 16 | 10.5 | 82 |
| general-purpose (opus) | 1 | 44 | 6.8 | 162 |
| verifier (sonnet) | 9 | 13 | 6.0 | 45 |
| saga-consistency-reviewer (sonnet) | 3 | 17 | 5.5 | 113 |
| security-reviewer (sonnet) | 4 | 11 | 4.2 | 72 |
| concurrency-reviewer (sonnet) | 2 | 11 | 2.6 | 73 |
| migration-reviewer (sonnet) | 1 | 15 | 1.3 | 65 |
| api-doc-sync (sonnet) | 1 | 11 | 0.9 | 68 |
