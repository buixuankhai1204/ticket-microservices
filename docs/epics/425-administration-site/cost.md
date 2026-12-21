# Cost of epic 425-administration-site

Units are tokens weighted by price, for comparing runs, not money.

| Metric | 347-held-booking-addons | 373-membership-star-discounts | 425-administration-site |
|---|---|---|---|
| Total, M units | 72.2 | 172.8 | 398.6 |
| Tasks | 6 | 25 | 31 |
| M units per task | 12.03 | 6.91 | 12.86 |
| Orchestrator share, % | — | 25 | 38 |
| Orchestrator cache read per turn, k | — | 246 | 470 |
| Turns per implementer run | 31 | 44 | 49 |
| Code reviews per task | 1.33 | 1.08 | 1.39 |

| Agent (model) | Runs | Turns per run | M units | Cache read per turn, k |
|---|---|---|---|---|
| implementer (sonnet) | 33 | 43 | 135.3 | 171 |
| orchestrator (sonnet) | 1 | 705 | 135.1 | 453 |
| diagram-conformance-reviewer (sonnet) | 31 | 9 | 21.3 | 57 |
| implementer (haiku) | 5 | 88 | 18.5 | 272 |
| orchestrator (haiku) | 1 | 237 | 14.8 | 521 |
| verifier (sonnet) | 36 | 8 | 11.1 | 30 |
| code-reviewer (sonnet) | 18 | 8 | 10.5 | 53 |
| code-reviewer (haiku) | 25 | 17 | 9.7 | 69 |
| security-reviewer (sonnet) | 20 | 6 | 7.5 | 40 |
| spec-reviewer (sonnet) | 2 | 44 | 6.8 | 121 |
| concurrency-reviewer (haiku) | 15 | 10 | 4.4 | 53 |
| saga-consistency-reviewer (sonnet) | 4 | 10 | 3.6 | 67 |
| scalability-reviewer (sonnet) | 6 | 8 | 3.5 | 42 |
| concurrency-reviewer (sonnet) | 5 | 7 | 3.2 | 43 |
| verifier (haiku) | 19 | 9 | 2.3 | 34 |
| diagram-conformance-reviewer (haiku) | 5 | 16 | 1.9 | 62 |
| security-reviewer (haiku) | 13 | 6 | 1.9 | 38 |
| api-contract-reviewer (sonnet) | 5 | 6 | 1.7 | 37 |
| api-doc-sync (sonnet) | 1 | 10 | 1.6 | 76 |
| migration-reviewer (sonnet) | 4 | 7 | 1.6 | 35 |
| scalability-reviewer (haiku) | 6 | 8 | 1.4 | 45 |
| spec-reviewer (opus) | 1 | 11 | 0.8 | 51 |
