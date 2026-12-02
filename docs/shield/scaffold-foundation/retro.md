# moarch-web 0.1.0, the scaffold foundation: retro

Date: 2026-12-02. Round 1. Sessions read: 5. Subagent runs read: 12.

Sessions 4 and 6 (8 subagent runs) belong to moarch's `core-features` and were
left out of the numbers. claude-config commits `fc29323` and `ea16a0a` already
answer several gaps this feature exposed (the size limit and Fury, re-checking
only the latest fix's files, linked findings, proving a fix on every target,
returns counted across sessions); nothing below repeats them.

## The line in numbers

| Station | Rounds | Sent back | Note |
|---|---|---|---|
| Stark (+ Reed, spec reviewer) | 1, plus 1 amendment | — | the reviewer found 61 problems; the spec grew from 28 to 36 criteria, 18 tasks |
| JARVIS | 4 (build + 3 fix rounds) | — | asked the user twice while building |
| EDITH | 4 | — | 35/36 in round 1 (AC18 needed Docker), then 36/36 three times |
| Ultron | 2 reported, 1 cut short | 2× | round 3 was cut by the usage limit, then dropped by Fury |
| Vision | 2 | 1× | not worthy (V1–V6), then worthy (V18–V20 to Later) |
| Fury | 1 | — | ship, then harden in `scaffold-hardening` |
| FRIDAY | 0 | — | the user put the feature on `main` as the first commit |

User questions: 16, plus 3 grilling rounds and the approval. User corrections:
0 (the user changed the line's order 3 times). Failed tool calls: 32 (20 in the
main sessions, 12 in subagents). The usage limit was hit 4 times and the
context compacted 4 times, from 2026-11-30 19:17 to 2026-12-02 21:18. The
shell changed what was written 14 times while editing files.

## Station by station

### Stark
- **Went well:** drafted round 1 before Reed reported; checked Reed's and the
  reviewer's facts; recorded ADR 0001–0007 and the glossary as answers
  settled. The Risk section named every area Ultron's 27 findings landed in.
- **Where the factory can help:** two framework claims (Next standalone and
  `X-Forwarded-For`, AC23's offline reload) could not be checked before code
  existed; JARVIS met both and asked. Considered, not proposed.

### Reed
- **Went well:** four spec decisions are his, including the user's real
  address in `X-Forwarded-For`, which heavy's `server.ts` rests on; his
  init-order fact became moarch-py fix 3.
- **Where the factory can help:** nothing found.

### JARVIS
- **Went well:** ran real generated projects, which caught bugs unit tests hid;
  asked at the two real spec conflicts with evidence; a docs link beside every
  framework decision; every fix from a red test, often checked by mutation;
  named the failed premises behind U18 and U20.
- **Where the factory can help:** five build decisions changed the spec
  unapproved (H1); edits through the shell (H2); one kind of problem fixed
  case by case (H3).

### EDITH
- **Went well:** every report says where it was verified and what was not run;
  `tests/light-image-config.test.ts` brought the Docker-only config into CI,
  checked by 8 mutations; F4 reported as a flake, not a pass.
- **Where the factory can help:** 4 calls hit a blocked `sleep`; the harness's
  message taught the fix. Considered, not proposed.

### Ultron
- **Went well:** U18 proved a Windows build hides a Linux file mode; U20
  noticed his own shell's setting hid npm's shim; an exact "Tried and held"
  list; proofs tagged `security`.
- **Where the factory can help:** the half-written / raw-stack-trace kind kept
  appearing (H3).

### Vision
- **Went well:** V1 found five silent spec changes with spec and code lines;
  each finding came with a trigger; round 2 read each U18–U27 fix itself and
  caught the stale statuses; the gate held when asked to run out of order.
- **Where the factory can help:** V20 relates to U23 only in prose (H3).

### Fury
- **Went well:** stopped the loop with a reason in numbers; checked the plan
  review's facts; raised the missing repository base.
- **Where the factory can help:** no path for a feature slug, so he improvised
  (H5); the repository base came up on day 3 (H4).

### FRIDAY
Not run.

## Findings

- **H1** (the factory, a hand-off) `skills/factory/jarvis/SKILL.md`: spec
  changes are not classified at hand-over, so V1 found five unapproved ones a
  day later. Upgrade: the build-notes template marks each decision
  `Spec: unchanged | changes <section> | loosens <gate>; approved by the user
  <date>`, and step 5 sends every unapproved one to the user in one question
  before EDITH. Status: applied
- **H2** (the factory, a check) new `hooks/shell-edit-check.mts` and
  `hooks/shell-edit-rules.mts`: files inside the repo were edited through the
  shell 14 times, mangling backslashes and skipping the format-and-lint hook.
  Upgrade: a PreToolUse hook on Bash and PowerShell that blocks `sed -i`,
  `perl -i`, inline Python/Node writes, heredocs and redirects into a path
  inside the repository, with tests from this feature's cases. Status: not now
- **H3** (the factory, an instruction and a hand-off)
  `skills/factory/jarvis/SKILL.md`, `agents/factory/vision.md`: seven findings
  of one kind (V2, V10, U6, U23, U24, V19, V20) over four rounds. Upgrade:
  JARVIS closes a code-pattern kind with a lint rule or type; Vision links a
  finding to an earlier one of the same kind. Status: applied
- **H4** (the factory, an instruction) `skills/factory/fury/SKILL.md`: a new
  repository gets its remote and a first commit before B1, so CI runs from the
  start (a first push would have shown U18 a day earlier). Status: not now
- **H5** (the factory, an instruction) `skills/factory/fury/SKILL.md`: Fury
  takes a feature's slug and plans a harden initiative around it, as B0.
  Status: not now
- **H6** (the code) `src/cli.ts:158-171`, `src/commands/*.ts`,
  `eslint.config.ts`: one base class for the errors a person can act on,
  caught once in `runProgram`, and `no-restricted-imports` for `node:fs`
  writes outside `src/file-plan.ts`. Closes V19 and V20's kind. Status: not
  now (the scaffold-hardening plan's Later list)
- **H7** (the code) `src/manifest.ts:212-218`: every read failure says "no
  manifest"; read through `readIfExists` and name other errors as they are.
  Status: not now (the plan's Later list)
- **H8** (the code, a nit) `src/feature.ts:49`: `pascalCase` repeats
  `capitalize` in `src/naming.ts:87`. Status: not now (the plan's Later list)

## Considered, not proposed

- Stark's reviewer checking framework claims against pinned docs: JARVIS
  caught both and asked; new projects now start with Fury's walking skeleton.
- The condense script matching another repo's feature through tool output:
  less effect than H1–H5.
- EDITH's blocked `sleep` calls: the harness names Monitor itself.
- `test-driven-development` not loaded in the first build: red-first was
  followed throughout.
- No design skill for the UI templates: the starter UI is small and already
  uses OKLCH and system fonts.
- EDITH re-running JARVIS's scaffold suites: that independence is the point.
- Two lines on one machine (F4): the user's choice; B1 owns the headroom.

## Keep doing

- Red test first, with mutation checks.
- Real generated projects in the scaffold suite.
- A docs link beside every framework decision.
- "Verified on", with what was not run.
- Proof tests tagged `security`.
- Fast-suite checks of Docker-only config.
