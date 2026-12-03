---
name: lean
description: Work in token-saving mode on Bermi Connect. Use on every task in this repo to keep sessions cheap - short answers, targeted reads, no subagents unless asked.
---

# Lean mode (save tokens and credits)

- Read only what the task needs: `grep -n` first, then `sed -n 'A,Bp'` on the lines you need. Never cat whole big files or lockfiles.
- Pipe noisy commands through `tail`/`grep` (builds, tests, installs). Show totals, not full logs.
- Batch independent commands into one shell call.
- No subagents unless the founder asks for them. One focused session beats several agents re-reading the repo.
- Do not re-run checks that already passed in this session unless code changed.
- Make small, direct edits. No refactors, new frameworks or extra files the task did not ask for.
- Replies: a few short lines - what changed, what passed, what is left. No long summaries.
- Remember: Bermi is a simple white-label layer over Textify. Textify does the real work; never show its name to customers.
