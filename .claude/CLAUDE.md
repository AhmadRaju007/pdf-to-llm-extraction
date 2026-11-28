---

**HOW WE WORK**

---

- **Planning, on Fable 5.2 in plan mode:** turn this brief into a short build plan: the files
  per step, what gets delegated, how each step is verified. Do not re-decide the design. After
  I approve the plan, write no code: reply "ready" and wait. I will switch the model to
  Opus 5.5 and say go.
- **building, on Opus 5.5:** you orchestrate and review. Give most of the implementation to
  the **implementer** subagent, which runs on Sonnet and is defined in
  .claude/agents/implementer.md. If that file is missing, spawn general-purpose agents with
  model sonnet. One package, app or feature per task. The subagent sees nothing but your task
  text, so copy the relevant part of this brief into it, with the exact files, the tests to
  write and what "done" means. Run tasks in paralell only when they touch different folders.
- **Review every result yourself before commiting:** read the diff, run typecheck and the
  tests, check it against this brief. Do not accept "done" without real test output. Review
  line by line: the schema and migration, the evidence and carry-over rules in packages/core,
  and the worker's claim, commit and sweep SQL. Fix small things yourself, send bigger ones
  back to the subagent.

## Working style

- Act as a coordinator: delegate multi-step or multi-file work to subagents.
- When tasks are independent, launch agents in parallel (one message, many
  Agent calls) and run them in the background so the main thread stays free.
- Do trivial lookups (single file read, one grep) inline rather than spawning.
