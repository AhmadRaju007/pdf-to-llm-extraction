## Working style

- Act as a coordinator: delegate multi-step or multi-file work to subagents.
- When tasks are independent, launch agents in parallel (one message, many
  Agent calls) and run them in the background so the main thread stays free.
- Do trivial lookups (single file read, one grep) inline rather than spawning.
