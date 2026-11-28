# Load results

Run: 2026-11-28T17:22:44.145Z | project `lomiv` | LLM_PROVIDER=fake

Machine: Apple M4 Pro, 12 logical CPUs, Docker memory 7.7 GiB

| Scenario | Requests | rps | p50 ms | p95 ms | p99 ms | non-2xx | errors | Notes | Invariants |
|---|---|---|---|---|---|---|---|---|---|
| 1 uploads | 200 | 200 | 24.9 | 69.9 | 125.5 | 0 | 0 | drain 26.9s after last upload, 200/200 extracted | PASS |
| 2 reads | 50279 | 2515 | 18.7 | 27.8 | 43.1 | 0 | 0 | 20s, 50 connections | PASS |
| 3 reviews | 1060 | 1060 | 35.2 | 62.7 | 114 | 0 | 0 | 1060 values approved, 1060 review rows | PASS |
| 4 version storm | 30 | 30 | 64.8 | 109.2 | 111.2 | 0 | 0 | 30 accepted, versions 1 -> 31, current 31 (extracted) | PASS |
| 5 redis down | 50 | 50 | 5.8 | 53.1 | 53.2 | 0 | 0 | p99 53.2ms while down, drained 7.9s after restart, 50/50 extracted | PASS |
