# Chaos results

Run: 2026-11-28T17:20:46Z | project `lomiv` | LLM_PROVIDER=fake, LLM_FAKE_DELAY_MS=8000

Machine: Apple M4 Pro, 12 logical CPUs, Docker memory 7.7 GiB

| Scenario | Recovery (s) | Result | Expectation |
|---|---|---|---|
| 1 kill worker (SIGKILL) mid-extraction | 41 | PASS | lease 30s + sweep expected |
| 3 FLUSHALL + restart redis and worker | 21 | PASS | reconciler re-adds queued rows |
| 2 FLUSHALL with worker running | 17 | PASS | reconciler re-adds queued rows |
| 4 upload v2 while v1 extracting | 8 | PASS | v1 superseded, v2 extracted |
| 5 double retry | 11 | PASS | one 202, one 409 retry_not_allowed |

Invariants checked after every scenario: nothing queued/extracting; no duplicate (version, field) values or (version, attempt) runs; run count == attempt; extracted versions have all fields; no open run on a non-extracting version.
