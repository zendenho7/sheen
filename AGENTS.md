# AGENTS.md

Rules for how work is done here, not a description of the project. **This file** says how to
work; **the docs** (`README.md`, `docs/`) say what the project is, does and has decided, as the
code does it now; **the checks** (tests, lint, release gate) hold what must never break. Part 1
is the baseline, the same in every project and naming nothing of this one; Part 2 adds what
this project needs. The owner's word in chat comes first, then Part 2, then Part 1; a Part 2
rule that changes Part 1 says so.

# Part 1 — Baseline

## Boundaries

- **Always:** keep secrets (keys, passwords, tokens, credential files) out of code, commits,
  logs and replies; they leak once and cannot be taken back. Keep scratch files (scripts,
  screenshots, notes) in the system temp folder, never in the repository. Run one heavy job
  at a time (a model checker, a full build or suite, a browser run) with a memory and time
  cap, and stop what you started before you finish: parallel ones have exhausted a machine.
  Check on a command that has printed nothing for ten minutes rather than wait on it.
- **Ask first:** pushing, merging or releasing; deleting outside the repository; acting on a
  shared machine or service; large downloads; a new package; changing a decision (see
  Decisions) or this file.
- **Never:** stop processes or containers you did not start, or by name pattern (`pkill`,
  `taskkill /IM`): other people's work runs beside yours. Never force-push over others' work.
  Never skip, weaken or delete a failing check to get past it; fix the cause or ask.

## Making a change

A change is done when its code, tests and docs agree, in one commit.

1. **Read first:** the code around the change and the page that owns its topic; follow their
   patterns. Ask only when the request is unclear or the change is on the Ask-first list;
   otherwise decide, say what you decided, and go on. Never ask only to confirm you should
   continue: the owner stops you when they disagree.
2. **Plan a change that crosses a boundary, then build it.** When it touches more than one
   module, or adds stored data, a public interface, a setting, a process or a package, state
   in a few lines the modules and interfaces it changes, the data it stores and the tests
   that will prove it, and why this design over another. Wait for the owner only when it
   changes a stored format or a public protocol, or is on the Ask-first list.
3. **Write the tests first:** the promises of a feature; for a bug, a test that fails the way
   the bug does.
4. **Make the smallest change that does the whole job,** at the cause, not where the symptom
   shows. No speculative helpers, options or refactors.
5. **Finish what you start:** a change that moves code or data to a new path removes the old
   path in the same piece of work. Never leave two ways to do one thing. Stop only at a clean
   tree: every change committed or reverted.
6. **Report what is true, result first, no preamble:** what changed, which checks ran and
   passed, which did not run, and what is left. Never claim a check you did not run.

## Design for change

Build only what is needed now, and build it so the next change is easy: rework comes from
boundaries added after the code that needed them, and from features built before their need.

1. **Each module owns one area:** its data, its rules and the decisions in it that are likely
   to change, hidden behind a small public interface. Other code uses only that interface,
   never the module's files, tables or private names.
2. **Make modules deep:** a simple interface over real work. Do not stack thin layers that only
   pass calls on, and do not let one file or class do two jobs. A name that needs "and" or
   "manager" usually hides two jobs; split it by job before you add to it.
3. **Dependencies point one way,** from higher modules to lower ones, never in a cycle. A lower
   module that needs a higher one's answer calls an interface the higher one registers.
4. **Put each outside system behind one adapter** (a third-party API, a CLI, a remote host, a
   runtime), so it can be replaced, and faked in tests.
5. **Design data and interfaces first; they are the hardest to change.** Decide what makes each
   record unique before you store it. Change a schema, API or file format by expand, migrate,
   contract: add the new form, move every user, then remove the old; each step ships alone.
6. **Keep the public surface small:** every name, field or behaviour another module, a client
   or a stored file can see will be relied on. Export only what is used.
7. **Solve the problem known now:** no presumed features, options or generic frameworks.
   Generalise at the third real use, not the first; an abstraction that makes today's code
   harder to read is wrong. This never excuses code that is hard to change.
8. **One source of truth:** each constant, setting, error code, state and rule is defined once
   and imported, never copied.

## Code for scale

For services and long-running code; a script or a library keeps the rules that fit it.

1. **Everything that grows is bounded:** lists and API results are paged; queues, caches and
   in-memory buffers have a size limit; work over many records runs in the database with a
   limit, never as a loop over every row.
2. **Every call that leaves the process has a timeout** (network, subprocess, lock, database
   wait), and its failure is handled. Retry only what is safe to repeat, a bounded number of
   times.
3. **Slow work leaves the request:** what can take more than a second (copies, imports, disk
   writes, remote calls the answer does not need) runs as a job or in a background thread.
4. **State lives in storage, not in process memory,** so a process can restart, be replaced or
   be split without losing work. A job or handler is safe to run twice.
5. **Shared state has one owner:** one lock guards it, and every thread has a name and an owner
   that stops it.
6. **Measure before you optimise or scale out:** name the number you improve and measure it
   before and after. Add a process, replica, cache or queue only for a measured need.

## Code documentation

Written for someone new to the code, agent or human.

1. **Each module starts with a doc comment** (a docstring, JSDoc or the language's own): what
   it owns, what it leaves to others, and where to start reading.
2. **Each public function and class has a doc comment that states its promise:** what it returns
   or does, in the product's words; units; the errors it raises; its side effects (writes,
   network, threads). Add or fix it whenever you touch the code. A private helper gets one when
   its name is not enough.
3. **Names use the product's words,** the same in code, API, interface and docs; one word for
   one concept. Define a new concept's word once, in the docs.
4. **Comments say why, in a line or two,** with no links to documents or plans. Remove code
   that is proven dead.
5. **The code map in the architecture page lists every module** and what it may use; update it
   when you add, split or move one.

## Testing

1. **Never write a tautological test,** one that passes whatever the code does: it asserts
   what it set up itself, what a mock was told to return, or a value computed by the code
   under test or a copy of its logic. A test states one promise of the feature: a fixed, small,
   synthetic input and the exact output promised, written out by hand, so it reads as a true
   sentence about the feature and fails when the promise breaks.
2. **Run isolated tests of the feature or edit you changed,** one file or one test, with format
   and lint. Run an end-to-end test (a live server, a deployment, a load or fault test, real
   hardware or paid services) only when no isolated test can show the behaviour, such as a
   handover between processes, and say why before you run it. Looking at a page you changed
   in a local run is not an end-to-end test.
3. **Test through the public interface,** so the tests survive a change inside the module.
4. **The full suite is the gate to `main`:** run it, and everything else CI runs, right before
   you push to `main` or release, so `main` is never red from a check only CI ran.

## Documentation

1. **Docs change with the code.** Before each commit, search the docs and comments for every
   name the change touched (setting, route, field, state, command, UI label) and make each
   place true. Delete what is no longer true; never mark it old: git keeps the history.
2. **Document what the code does now,** each claim, command, default and UI name checked
   against the code. Plans and requests are not docs: keep them out of the guides.
3. **Use one layout.** Each page, or at least each section, is one of four kinds, because
   mixing them makes each harder to use: a *tutorial* teaches by doing, a *how-to* gives the
   steps to one goal, *reference* states facts completely and neutrally, *explanation* says why.
   - `README.md`: what it is and for whom, main features, a quick start, links to the guides.
   - `docs/README.md`: the index, one row per page, by what the reader wants to do.
   - `docs/ARCHITECTURE.md`: explanation: the parts and how they connect, a code map (where
     the thing that does X lives), the invariants and the lifecycle charts.
   - How-to guides (setup, operations) give numbered steps and link the reference they use;
     reference (API, configuration) follows the shape of what it describes, checked by tests.
4. **Each topic lives in one place;** every other place links to it. A new topic goes into the
   page of its kind and topic, and into the index.
5. **A workplan lives in `docs/workplan/`**, never loose in `docs/` and never folded into
   `ROADMAP.md`: that file says what is done and what is open; a workplan says how a piece of it
   will be carried out, in order, and is retired once its work lands. Name it
   `<topic>-workplan.md` so it sorts with its siblings.

## Diagrams

1. **Model-check only coordination between processes** (a leader, a lease, a handover, a
   sync): a TLA+ model of its states, steps and rules, checked with TLC and drawn as a
   statechart. Each rule the reader agrees to is an invariant; never weaken one to make it
   hold. Other lifecycles get tests and, when it helps, a Mermaid chart.
2. **Each rule a model checks has a plain test of the code,** and each bug path it finds is
   replayed as a test. Never edit a drawn chart by hand; draw it again.
3. **Other diagrams are hand-written Mermaid** in the page that owns the topic, about 20 arrows
   or fewer. Never commit diagrams generated from a code graph: they explain no behaviour.

## User interface

1. **Design from the seat of the person who uses it,** end user or developer: what they need to
   see and do, in the fewest steps; then the API that serves it. Show loading, empty and failed
   (with the server's message) plainly; keep the view and focus where the person left them.
   Before you deliver, look at it in a browser at full and narrow width, in each theme.
2. **Reuse what the interface already has:** components, helpers, CSS classes, colours. Add or
   restyle one only when the owner asks; when nothing fits, propose the smallest addition.
3. **Show a card's state inside it:** a dot, an icon or a word in its header, on the card's own
   fill. Never a coloured strip along one edge of a card or row; it reads as template filler.

## Commits

One logical change per commit, subject `type(scope): summary` (`feat`, `fix`, `perf`, `docs`,
`test`, `refactor`, `build`, `ci`, `chore`), lowercase, present tense, no final period.

## Decisions

A decision (what the product does, how its parts fit) lives in the page that owns its topic,
an important one also in a test whose doc comment gives the reason in a sentence. Decisions can
change: the owner approves, then one commit changes the code, its tests, page and any chart, and
any rule here, and deletes the old wording.

## Evolving this file

1. **A correction given twice, or a mistake that cost real time, becomes a check first** (a
   test, lint rule, hook or CI step): a check holds where a prose rule fades. It becomes a rule
   here only when no check can catch it, or for a way of working the code does not show.
   Never put here a description of the project (architecture, features, decisions, history),
   what the code, tools or docs already show, or a one-off instruction.
2. **Put each rule where it belongs:** Part 1 if it holds for any project, and then with no
   name, path, tool or product word of this one; Part 2 if only here; a procedure in a guide or
   skill that Part 2 links; a rule that must never break in a test, hook or CI check that Part
   2 names.
3. **Write it to be followed:** one checkable behaviour, its reason in a clause, what to do
   rather than what to avoid, exact commands and paths. No capitals or "IMPORTANT": emphasis
   makes a model over-apply a rule. Most important first.
4. **Keep it under 250 lines and true,** since every line is read on every task: a new rule
   merges with or replaces a weaker one; a stale or contradicting rule is fixed or removed. A
   rule missed again means a shorter file or a check, never more emphasis.
5. **Propose, do not apply:** show the owner the rule, where it goes and why; write it after
   approval, as its own commit (`docs(agents): ...`).

# Part 2 — sheen

A GNOME Shell extension runs inside the desktop: a mistake in it can freeze or end the
owner's session. So:

- **Never try a change in the owner's desktop.** Run it in `linux/tools/desktop`, which has a bus,
  settings and files of its own, and read the log it prints: it must name nothing of ours.
- **Never switch it on or off for the owner** (`linux/tools/switch`, `gnome-extensions`): say how.
- **Nothing slow or blocking in the extension:** no synchronous calls, no polling faster than
  once a second, and only while what it feeds is open.
- **Drawings are looked at:** a change to what is shown is checked in dark and in light.
- Before a commit: `tools/check`.

## Swarms (overrides Part 1)

The lead lands shared interfaces first and assigns one worktree per writer with disjoint files.
Writers write tests, code and docs, freeze the diff and hand off base, paths, tests and risks.
Reviewers read only. Only the lead builds, runs checks as work arrives, commits with hooks and
lands verified batches. Return failures and retest edits. Pause new writers at two waiting.
Retire only merged, idle trees after checking ownership and local files.
