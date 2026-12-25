---
name: review-branch
description: Review the current FormFusion branch with the project's reviewer agents (general, accessibility, performance, security, native validation) before pushing or opening a PR. Required before any git push or gh pr create, which the guard hook blocks until this review passes for the current commit. Use when asked to review the branch, before pushing, or when a push is blocked with "has not passed review".
---

# Review the branch before pushing

The guard hook blocks `git push` and `gh pr create` until the current commit has passed this review. Follow these steps in order. Don't skip a reviewer that the plan selects.

## 1. Prepare

1. Commit everything that should be pushed. The review covers `HEAD`, and uncommitted changes aren't part of it. If the tree is dirty, ask the user whether to commit first.
2. Run `git fetch origin main --quiet`.
3. Run `npm run verify`. If it fails, fix it before reviewing: reviewers don't repeat what the checks catch.
4. Run `node scripts/review-gate.mjs plan`. It prints `base`, `head`, the changed `files` and the `reviewers` to run.
5. Run `npm run docs-impact` and keep its output for the code reviewer.

## 2. Run the reviewers in parallel

In a single message, start one Agent call for each reviewer in the plan, with `subagent_type` set to the reviewer's name (`code-reviewer`, `a11y-reviewer`, `performance-reviewer`, `security-reviewer`, `validation-reviewer`). Give each one the same prompt:

```
Review this FormFusion branch.
BASE: <base>
HEAD: <head>
Changed files:
<files, one per line>
Docs impact:
<docs-impact output>
Follow .claude/review-protocol.md and your agent instructions. Return only the report in the protocol's format.
```

Wait for all of them. Don't write or guess any reviewer's result.

## 3. Report to the user

1. Merge the reports: drop duplicates (the same problem at the same place), keep the more specific one, and sort by severity: blocking, should-fix, nit. Group by file.
2. Before you report a blocking finding, check that it's real: open the line and confirm the scenario. If it doesn't hold, drop it and say why in one line.
3. Show the user a table of reviewers and verdicts, then the findings with their file:line, scenario and fix.

## 4. Fix, re-review, record

- If there are blocking findings, don't record the review. Offer to fix them, and fix only what the user agrees to. After fixing, commit and run this skill again from step 1, because the new commit needs its own review.
- Should-fix and nit findings don't block the push. List them, and fix them only if the user wants.
- Once every reviewer in the plan returned `VERDICT: pass`, or every blocking finding was dropped in step 3.2, record the review:

  ```
  node scripts/review-gate.mjs record code-reviewer=pass a11y-reviewer=pass …
  ```

  Use one `<reviewer>=pass` for each reviewer in the plan. `record` refuses if a planned reviewer is missing or the tree is dirty.

Only `record` writes review records. Never create or edit them any other way, and never record a reviewer that didn't run or that returned `fail`.

Then tell the user the branch can be pushed. Push only if they asked you to.
