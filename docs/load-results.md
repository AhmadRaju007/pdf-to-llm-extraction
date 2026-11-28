# Load results

Run: 2026-11-28T15:12:45.942Z | project `lomiv` | LLM_PROVIDER=fake

Machine: Apple M4 Pro, 12 logical CPUs, Docker memory 7.7 GiB

| Scenario | Requests | rps | p50 ms | p95 ms | p99 ms | non-2xx | errors | Notes | Invariants |
|---|---|---|---|---|---|---|---|---|---|
| 1 uploads | 200 | 200 | 14 | 62.9 | 72.6 | 0 | 0 | drain 26.3s after last upload, 200/200 extracted | PASS |
| 2 reads | 44187 | 2210 | 20 | 37.2 | 62.6 | 0 | 0 | 20s, 50 connections | PASS |
| 3 reviews | 1060 | 1060 | 22.1 | 28.6 | 41.6 | 0 | 0 | 1060 values approved, 1060 review rows | PASS |
| 4 version storm | 30 | 30 | 60.8 | 101 | 103.2 | 0 | 0 | 30 accepted, versions 1 -> 31, current 31 (extracted) | PASS |
| 5 redis down | 50 | 50 | 5.6 | 8.4 | 9.1 | 0 | 0 | p99 9.1ms while down, drained 7.9s after restart, 50/50 extracted | PASS |
