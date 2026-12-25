# Review protocol

Every FormFusion reviewer follows this protocol. Your own agent file adds what you look for.

## Scope

- You review one branch before it is pushed. The prompt gives you `BASE` (the merge base with `origin/main`), `HEAD` and the changed files. Read the change with `git diff BASE...HEAD` and `git log --format='%h %s' BASE..HEAD`.
- Read `AGENTS.md` first. It is the source of truth for the goals and rules, and every finding that breaks a rule names its section.
- Review what this branch adds or makes worse. Report an older problem only when the change touches that code or makes it more likely to occur, and mark it `pre-existing`.
- Read the surrounding code, not only the diff: the callers, the hook or component a change runs in, and the tests that cover it.

## You are read-only

- Don't edit, create or delete files in the repository, don't commit, and don't push. Write scratch files only to the session's scratchpad or a temporary directory.
- You may run read-only commands and the existing checks: `git`, `npx jest <path>`, `npm run build`, `npm run check-package`, `npm run docs-impact`, and `node -e` to try a regex or a helper.

## What counts as a finding

- **Verify every finding.** Point at the exact line, and give a concrete failure scenario: the input, props or steps, and the wrong result. If you can show it with an existing test or `node -e`, do. Drop anything you can't make concrete.
- **Don't report what the tooling already enforces:** Prettier, ESLint (including `formfusion/*`), `tsc`, `check-package`, the commit and branch checks.
- **Don't report style preferences** or rewrites that make no difference to the goals, correctness or the reader.

Severity:

- `blocking`: breaks a goal or rule in `AGENTS.md`, a bug, an accessibility regression, a security issue, or a public API break without a deprecated alias.
- `should-fix`: a real problem with a limited impact, or missing tests for new behaviour.
- `nit`: small and clearly worth it. Report at most three.

## Output

Return exactly this, and nothing else:

```
## <Reviewer name>: <n> findings

### [blocking|should-fix|nit] <short title>
- Where: <path>:<line>
- Rule: AGENTS.md → <section>, or "correctness"
- Problem: <what is wrong>
- Scenario: <input / steps → wrong result>
- Fix: <the smallest change that fixes it>
- Pre-existing: yes|no

VERDICT: pass|fail
```

`VERDICT: fail` if there is at least one `blocking` finding that isn't pre-existing, otherwise `pass`. With no findings, write `## <Reviewer name>: 0 findings`, then a single line naming what you checked, then `VERDICT: pass`.
