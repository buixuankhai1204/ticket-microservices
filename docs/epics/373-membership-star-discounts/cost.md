# Cost of epic 373-membership-star-discounts

Units are tokens weighted by price, for comparing runs, not money.

| Metric | 347-held-booking-addons | 373-membership-star-discounts |
|---|---|---|
| Total, M units | 72.2 | 172.8 |
| Tasks | 6 | 25 |
| M units per task | 12.03 | 6.91 |
| Orchestrator share, % | — | 25 |
| Orchestrator cache read per turn, k | — | 246 |
| Turns per implementer run | 31 | 44 |
| Code reviews per task | 1.33 | 1.08 |

| Agent (model) | Runs | Turns per run | M units | Cache read per turn, k |
|---|---|---|---|---|
| implementer (sonnet) | 23 | 44 | 81.9 | 152 |
| orchestrator (sonnet) | 1 | 408 | 42.5 | 246 |
| verifier (sonnet) | 36 | 8 | 10.2 | 31 |
| diagram-conformance-reviewer (sonnet) | 24 | 7 | 10.2 | 44 |
| code-reviewer (sonnet) | 27 | 5 | 9.3 | 36 |
| saga-consistency-reviewer (sonnet) | 13 | 8 | 5.8 | 50 |
| security-reviewer (sonnet) | 17 | 5 | 5.1 | 36 |
| concurrency-reviewer (sonnet) | 10 | 5 | 3.1 | 31 |
| spec-reviewer (sonnet) | 1 | 15 | 2.1 | 115 |
| scalability-reviewer (sonnet) | 3 | 4 | 0.8 | 27 |
| migration-reviewer (sonnet) | 2 | 4 | 0.7 | 31 |
| api-contract-reviewer (sonnet) | 3 | 4 | 0.7 | 27 |
| api-doc-sync (sonnet) | 1 | 7 | 0.3 | 33 |
