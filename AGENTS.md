# AGENTS.md

Guidance for AI agents and contributors working on **FormFusion**, a React form library built on native HTML constraint validation. Its focus is minimal, field-level re-renders, accessibility that is always correct, and zero dependencies with a minimal bundle.

## Goals

These five goals decide every design question. A change that works against one of them needs a very good reason. Say so explicitly in the PR.

1. **Minimal re-renders.** Rendering is never a side effect of using the form.
2. **Field-level re-renders only.** A field re-renders only when _its own_ value or _its own_ error changes. Typing in one field never re-renders another field or `<Form>`.
3. **Native validation first.** Validation is built on HTML constraint validation: `pattern`, `required`, `type`, `validity`, `setCustomValidity`, `checkValidity`. The browser's validity state is the source of truth. FormFusion adds patterns, messages and combinations on top of it and never replaces it with a JS-only validator.
4. **Accessibility always correct and present.** Every field has an associated label, and its error and helper text are linked to it. Its invalid state is announced. None of this is optional or opt-in, and every change has to keep it correct.
5. **Zero dependencies, minimal bundle.** No runtime `dependencies`, only the `react` peer dependency. Every byte shipped has to earn its place.

### How the goals translate into rules

- **State and rendering:**
  - Form state lives in one store per form (`src/state/store`). `<Form>` creates it, or uses `config.store` from `useForm`. Fields read it only through `useFormHelpers(name)`, which subscribes with `useStoreSelector` to their own value and error. Selectors return plain values or stable references, never new objects. `useConnect` subscribes to its own field's error the same way. `useForm` returns `values`, `errors` and `touched` as non-enumerable tracked getters: the calling component re-renders only for the slices it read in its last render, and spreading the form object reads nothing. Library code never reads those getters; it uses `store.getState()` in handlers and `useStoreSelector` in render. Public reads of part of the state go through `useFormState(form, selector)`.
  - The context value stays stable (`useMemo`), so changing state never re-renders every field that reads the context.
  - Reducers return the same state object when an update changes nothing, so subscribers aren't notified.
  - Update state only in event handlers or effects, never during render.
  - Event handlers read the current state at the moment of the event and don't subscribe, so `<Form>` doesn't re-render.
  - Submitted values come only from `getFormValues` (`src/utils/helpers.js`): `FormData` entries unchanged (repeated names become arrays), overlaid in `config` mode by the store values. A field whose element has `data-multiple` (a `Select multiple`) always submits its store value as an array, in both modes. Never parse or convert what the user typed.
- **Native validation:** the browser's validity must always match the current value. On every keystroke, fields call `updateValidity` (custom messages and combined patterns, no state update, no re-render). The error text and `aria-*` update on blur, change (`validateOnChange`), or the `invalid` event, through `validateField`. Don't block or replace native behaviour. Decide whether to submit with `form.checkValidity()`, not with JS `errors` state, which can be stale. Patterns must stay valid HTML `pattern` values.
- **Accessibility:**
  - Render `aria-invalid`, `aria-errormessage` and `aria-describedby` in JSX from state. Don't set them directly on the DOM, so React and user props can't overwrite them.
  - Error containers use `aria-live="polite"`. Labels use `htmlFor` / `id`, with the id falling back to `name`.
  - Keep visible focus styles and sufficient contrast.
  - `setCustomValidity` / `checkValidity` are the only direct DOM calls allowed, from event handlers. Reset clears custom validity with `resetValidity(form)` and resets state with the `RESET` action. Both `<Form onReset>` and `useForm().resetForm` do this, so a reset always leaves fields valid, error-free and back at `initialValues`.
  - `useConnect` requires `props.name` so it can render `aria-invalid` / `aria-errormessage` from state. Never read `ref.current` during render to find a field's name.
- **Zero dependencies and bundle size:**
  - `package.json` must have no `dependencies`. Write small helpers in-house instead of adding a package, even a tiny one, e.g. the subscription store.
  - Country-specific or rarely used data goes in separate optional `@formfusion/*` packages (postcodes, licence plates), not in the core bundle.
  - Keep code tree-shakeable: named ESM exports, no import-time side effects (`sideEffects` lists only `*.css`).
  - Current size: `index.mjs` is about 25.5 KB minified / 8.5 KB gzip, and `style.css` about 4.7 KB / 1.1 KB gzip. Check with `gzip -9c index.mjs | wc -c` after `npm run build`. State the size change in the PR, and justify any growth over ~0.5 KB gzip.
- **Tests guard the goals:**
  - The render-count tests in `src/__tests__/renders/` (`React.Profiler`) check that a change in one field doesn't re-render other fields or `<Form>`, and that repeating the same invalid value doesn't re-render. Changes to rendering or state must keep them passing. Extend them only when the behaviour they guard changes.
  - Field a11y (label association, `aria-invalid`, and `aria-errormessage` pointing at an existing error element) is asserted in the field's existing tests. Keep those assertions correct when a field changes.

## Project layout

```
src/
  index.js            Public entry point. Every public export goes through here.
  components/         Form, Input, Textarea, Select (.jsx)
  hooks/              useForm, useFormState (public), useFormHelpers(name) (per-field state + handlers),
                      useStoreSelector (subscribe to one value of the store)
  state/              store (createStore: getState/dispatch/subscribe), reducer, actions
  context/            FormContext
  constants/          regex.js (source of truth for patterns), types.js, patterns.js (`rules`),
                      validity.js, nativeTypes.js, inputmodes.js, hidden.js
  utils/              validate (shared field validation), validationProps (input props from type/validation),
                      combine, useConnect, mask, helpers
  style.css           Source styles (edit this file, not ./style.css)
  __tests__/          Jest + Testing Library suites, one folder per feature/pattern
index.d.ts            Hand-maintained TypeScript types (edit by hand)
index.js, index.mjs   Generated CJS/ESM bundles (esbuild). Git-ignored, never edit or commit.
style.css             Generated, prefixed and minified CSS. Git-ignored, never edit or commit.
scripts/              Zero-dependency checks: eslint-plugin.mjs (project lint rules), check-package.mjs
                      (package invariants + gzip budget), check-git.mjs (commits, branches, staged files),
                      check-docs.mjs (docs decision), review-gate.mjs (review records), and their
                      *.test.mjs files. Use .mjs only: build-js deletes top-level folders that contain .js files.
.githooks/            commit-msg and pre-commit hooks, enabled by `npm install` (core.hooksPath)
.claude/              Claude Code settings and hooks (guard, format + lint on edit, verify on stop),
                      reviewer agents (agents/), the review-branch skill and review-protocol.md
```

## Commands

```bash
npm install            # also enables the git hooks in .githooks/
npm test               # jest (jsdom)
npm run test:tooling   # node --test for scripts/ (lint rules, guard hook)
npm run lint           # eslint (flat config in eslint.config.mjs + scripts/eslint-plugin.mjs)
npm run typecheck      # tsc --noEmit over index.d.ts
npm run build          # prefix + minify CSS, then build index.js / index.mjs
npm run check-package  # package invariants and the gzip budget (after build)
npm run check-branch   # branch name follows type/topic
npm run docs-impact    # whether this branch needs a docs update, and which docs files
npm run format         # prettier --write .
npm run check-format   # prettier --check .
npm run verify         # everything CI runs, in order
```

Before you finish any change, run `npm run verify`. CI (`.github/workflows/ci.yml`) runs the same checks on every PR and on every push to `main`, and on PRs also checks the branch name and every commit message. Lint must have no errors, and new code shouldn't add warnings. The build output is git-ignored. `publish.yml` builds it fresh before every `npm publish`.

## Enforcement

The rules in this file are enforced wherever a check can do it. A failing check is never bypassed (`--no-verify`, disabling a rule, raising a budget without a reason). Fix the cause, or raise the rule itself in the PR.

| Rule                                                                                                                               | Enforced by                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Comments in library code: JSDoc that adds information, or a rare one-line `//` explaining why; nothing that restates names or code | ESLint `formfusion/comments` (tested by `npm run test:tooling`)             |
| No APIs newer than ES2018 in `src/`                                                                                                | ESLint `no-restricted-properties` / `no-restricted-globals`                 |
| Library code imports only `react` and relative modules                                                                             | ESLint `no-restricted-imports`                                              |
| `aria-*` is rendered in JSX, never set on the DOM                                                                                  | ESLint `no-restricted-syntax`                                               |
| Validation stays native: `setCustomValidity`, `SET_ERRORS` and regex checks on values only in `validate.js`, never `noValidate`    | ESLint `formfusion/native-validation`                                       |
| No runtime `dependencies`, `react` as the only peer, `sideEffects: ["*.css"]`                                                      | `check-package`                                                             |
| Gzip size within budget (`GZIP_BUDGET_BYTES`); raising it needs a justification in the PR                                          | `check-package`                                                             |
| Conventional Commits with lowercase types                                                                                          | `commit-msg` hook, CI                                                       |
| No `Co-authored-by:` trailers in commit messages                                                                                   | `commit-msg` hook, CI                                                       |
| Features and public API changes come with a docs PR, or a stated reason why none is needed                                         | Docs workflow (`scripts/check-docs.mjs`)                                    |
| Agents push or open a PR only after the reviewers passed for that exact commit                                                     | `review-branch` skill, `scripts/review-gate.mjs`, `.claude/hooks/guard.mjs` |
| `type/topic` branches, no commits on `main`                                                                                        | `pre-commit` hook, CI                                                       |
| Generated, release-owned and local files are never committed                                                                       | `pre-commit` hook                                                           |
| Agents don't edit generated or release-owned files, skip hooks, force-push, push to `main`, tag or publish                         | `.claude/hooks/guard.mjs`                                                   |
| Agents' edits are formatted and linted immediately; a turn can't end with failing checks                                           | `.claude/hooks/after-edit.mjs`, `.claude/hooks/verify-on-stop.mjs`          |

When you add a rule to this file that a check can enforce, add the check in the same PR.

## Code conventions

- **Language:** plain JavaScript and JSX. No TypeScript in `src/`. Babel (`preset-env`, `preset-react`) handles tests, and esbuild bundles for `browser` / `es2018`. esbuild only lowers syntax, not built-in methods, so don't use APIs newer than ES2018 in `src/` (e.g. `replaceAll`, `Object.hasOwn`, `.at()`, `Object.fromEntries`, `.flat()`).
- **Formatting (Prettier):** single quotes, semicolons, 2-space indent, `es5` trailing commas. Don't fight the formatter. In `.prettierignore`, generated root files are anchored (`/index.js`), so `src/**/index.js` is still formatted. Keep it that way. `/CHANGELOG.md` is ignored too, because Release Please writes it in its own style.
- **Linting (ESLint 9):** `@eslint/js` recommended, `react` and `react-hooks` rules. Prefix intentionally unused args and caught errors with `_` (`catch (_error)`). Comment empty catch blocks. Don't use redundant `Boolean(...)` casts.
- **Types:** `index.d.ts` is checked by `npm run typecheck` in strict mode, so keep it compiling. Form value types are opt-in: `useForm<T>` never infers `T` from `initialValues` (`NoInfer`), so untyped code and dynamic names like `setFieldValue(e.target.name, …)` keep compiling. Check type changes with a strict typed usage example, including `@ts-expect-error` cases.
- **Comments, in order of preference.**

  1. **Clear, clean, self-explanatory code.** Names and structure explain the code. Before you write any comment, try a clearer name, a small extracted function or a test.
  2. **JSDoc where code can't say it all.** Put `/** … */` directly above the declaration it documents. Use it to say:
     - what a hook, component or helper does and how to use it, when its name can't say that (e.g. which state a hook subscribes to, so what re-renders it);
     - which values a param accepts when its type allows more than it should. A `name: string` that must match a field's `name` attribute says so, with an example (`'billing.email'`);
     - behaviour a caller would otherwise get wrong (what is returned when, what is never called).
  3. **A one-line `//` comment, only when absolutely necessary.** It explains _why_ a line that would confuse a reader is there, such as a browser workaround, an off-by-one or a non-obvious calculation. It sits directly above that line or at its end. In CSS, the same rule applies to a one-line `/* */` (e.g. a negative margin, or a vendor-specific rule). These cases are rare.

  Not allowed: comments that restate the name or the code (`// checks validation` or `/** Checks validation. */` above `checkValidation`), `@param` tags without a description or with one that restates the param's name, empty or floating JSDoc, multi-line `//` runs, `/* */` blocks in JS, a `//` comment on a function (use JSDoc), commented-out code, TODOs (open an issue), inline ESLint config (it's disabled in `src/`), and comments that narrate design or rationale (that belongs in `AGENTS.md`, tests or the commit message). The comment lint requires in an intentionally empty `catch` block is allowed. Public API types and `/** @deprecated */` live in `index.d.ts`.

  `formfusion/comments` (`scripts/eslint-plugin.mjs`) enforces the form in JS and catches comments that restate names or code word for word. Whether a comment adds real value is still the author's and the reviewer's call.

- **Components:** function components with default exports, one per file in `src/components/`, named in PascalCase. Destructure props with defaults in the signature and pass the rest through with `...rest`. Use `forwardRef` where a ref is exposed (as `Form` does).
- **Hooks:** anything that calls a React hook must be named `use*` (e.g. `useConnect`, not `connect`) and must call hooks unconditionally, at the top level. Never put a hook call behind a ternary or an `if`.
- **Validation** lives in one place, `src/utils/validate.js`: `updateValidity` sets the browser validity and `validateField` also reports the error to state. Messages come from `resolveValidation(type, validation)`, which merges the user's `validation` over the type's defaults in `constants/validity.js`. Form fields (`Input`, `Textarea`, `Select` through `useFormHelpers`) and `useForm` / `useConnect` all use these two. Never copy validation logic into a hook or component. Input props that come from the type and validation (`type`, `pattern`, `data-*`, `maxLength`, `inputMode`, `onPaste`, `onInput` / `onBlur` / `onInvalid`) are built only by `getValidationProps` in `src/utils/validationProps.js`, which `Input` and `useConnect` both spread. When you change them, test both the Form-field path and the `useConnect` path.
- **User handlers are never replaced.** When a field needs its own `onChange`, `onFocus`, `onBlur`, `onInput`, `onInvalid` or `onPaste`, combine it with the user's handler through `callAll(ours, theirs)` (`src/utils/helpers.js`). Ours runs first, so the user's handler sees the updated state.
- **Checkable inputs** (`checkbox`, `radio`) keep the user's `value` and take `checked` from state: a checkbox stores `true`/`false`, and a radio group stores the chosen `value`.
- **Shared logic** goes in `useFormHelpers`. State changes go through `dispatch` with `ACTIONS` from `src/state/actions`, never through ad-hoc local state. See [Goals](#goals) for how fields may read state.
- **CSS class names** follow BEM with a `FormFusion-` prefix, e.g. `FormFusion-Input__root__field--checkbox`. User classes from `classes.*` / `className` are appended to the base class and never replace it.
- **Validation patterns:**
  - Add new regexes to `src/constants/regex.js` as `UPPER_SNAKE_CASE` string literals with escaped backslashes (`'\\d'`).
  - `types.js` derives kebab-case input types from them (`credit-card-number`), and `patterns.js` derives camelCase `rules` (`creditCardNumber`). Don't duplicate patterns by hand.
  - Escape user-supplied strings before interpolating them into regexes with `escape` in `patterns.js`.
  - Every pattern must compile with `new RegExp(`^(?:${pattern})$`, 'v')`, the way browsers compile the `pattern` attribute. Browsers ignore a pattern that doesn't compile (with only a console warning), and jsdom doesn't use the `v` flag, so only `src/__tests__/patterns/regex.test.js` catches it. In `v` mode, escape `-`, `/`, `(`, `)`, `[`, `]`, `{`, `}` and `|` inside a character class (`[\\w\\-]`, not `[\\w-]`).
  - List a type in `nativeTypes.js` only if the browser validates its format itself (e.g. `email`), because native types get no FormFusion pattern. Types the browser renders but doesn't check (e.g. `tel`) go in `hidden.js`, which keeps the HTML `type` and applies the pattern.
  - Core patterns stay generic. Country-specific formats belong in the optional `@formfusion/*` packages.
- **Security:** don't assign through user-controlled keys (`__proto__`). Use `Object.defineProperty`, as `getFormValues` does.
- **Peer dependency:** `react >= 16.8`. Don't use APIs newer than hooks without guarding them, for example by choosing `React.useSyncExternalStore` or a fallback once at module level and passing `getServerSnapshot` so server rendering works. No runtime dependencies; see [Goals](#goals).
- **Public API changes** need matching updates in `src/index.js`, `index.d.ts` and the README. Don't remove or rename a public export in a non-major release. Keep the old name as a deprecated alias (marked `/** @deprecated */` in `index.d.ts`) until the next major release, then remove it.

## Tests

- Tests go in `src/__tests__/<feature>/<name>.test.jsx`, e.g. `postalCodes/DE.test.jsx` or `combine/and.test.jsx`. Shared helpers go in `src/__tests__/utils/`, which Jest doesn't run as tests.
- Follow the existing style: render a `<Form>` containing the component, get the field with `screen.getByTestId('input')`, call `fireEvent.change`, then assert on `input.validity.valid`. Name tests like `Testing value: <value>, validity true|false`.
- For new patterns, include an `isRegexPatternValid` check plus both valid and invalid sample values.
- **Don't over-test.** Every test must be meaningful and check exactly one important behaviour that nothing else already covers. Don't add tests that repeat another test with a different value, check implementation details or trivial code (e.g. that an unsubscribe function unsubscribes), or exist only to raise coverage.
- **When to add or update tests:**
  - **New feature:** add new tests, only if the feature needs them, and as few as cover its behaviour.
  - **Updated feature or bug fix:** update the feature's existing tests (add the failing case to them, fix their assertions) instead of creating new test files. Create a new test only when no existing test covers that feature.
  - **Refactor:** existing tests must keep passing unchanged. Don't add tests for a refactor.
- Rendering and a11y guarantees are covered as described in [Goals](#goals).

## Documentation

The docs site lives in a separate repository, [formfusion-docs](https://github.com/mitevskasara/formfusion-docs). Its API pages are generated from JSON in `src/data/` (one file per component or hook), and the type and rule pages from `src/constants/types.ts` and `src/constants/patterns.ts`. A change that users can see must update the docs too: a new feature, prop, type, rule or validation message, a changed default or behaviour, or a deprecation.

- Run `npm run docs-impact` before you open a PR. It says whether the change needs a docs decision, and which docs files the changed code maps to.
- Open a PR in `formfusion-docs` on a branch with the same name, and link it in this PR's description: `Docs: https://github.com/mitevskasara/formfusion-docs/pull/<number>`. If the docs stay correct, write `Docs: not needed, <why>` instead.
- Update only the current docs. `src/data/v1/` and `src/pages/docs/v1/` are a frozen snapshot of 1.x.
- Merge the docs PR once the release that contains the change is published to npm, so the site never documents an unreleased version.

The Docs workflow (`.github/workflows/docs.yml`) requires the `Docs:` line whenever a PR has a `feat` or breaking commit, or changes the public surface (`index.d.ts`, `src/index.js`, `README.md`, or the type, rule and message constants). It also checks that a linked docs PR exists and wasn't closed without merging.

## Review

Every branch is reviewed by the reviewer agents in `.claude/agents/` before it is pushed. Run the `review-branch` skill (`/review-branch` in Claude Code). It runs `npm run verify`, picks the reviewers for the changed files (`node scripts/review-gate.mjs plan`), runs them in parallel and reports their findings.

| Reviewer               | Runs for                                                                | Checks                                                                                             |
| ---------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `code-reviewer`        | every change                                                            | correctness, conventions, public API, tests, commits, docs decision                                |
| `a11y-reviewer`        | components, `useConnect`, validation props, `src/style.css`             | labels, `aria-*`, live errors, keyboard and focus, `Select` widget pattern, contrast, focus styles |
| `performance-reviewer` | library code, `package.json`, `esbuild.js`                              | field-level re-renders, selectors, work per keystroke, bundle size and tree-shaking                |
| `security-reviewer`    | patterns, helpers, components, packages, workflows, scripts, `.claude/` | ReDoS, prototype pollution, XSS, dependencies, workflow injection, hooks                           |
| `validation-reviewer`  | components, hooks, constants, validation utils                          | native constraint validation, pattern correctness and placement, validity kept in sync             |

All five follow `.claude/review-protocol.md`: they are read-only, they verify every finding with a concrete scenario, and they end with `VERDICT: pass|fail`. A blocking finding stops the push. Fix it, commit, and review again, because the review covers one commit. When every reviewer passes, the skill records it with `node scripts/review-gate.mjs record`, and only then does the guard allow `git push` and `gh pr create`. Run each of them as a command of its own, not chained with `&&`, `;` or `|` and not wrapped in `bash -c` or `$(…)`, and push only the current branch, with no options other than `-u`, `-q` or `-v`: the guard checks the commit that is `HEAD` when the command starts. The guard also refuses git aliases, the `remote.<name>.push`, `remote.<name>.mirror` and `push.default` settings, git environment overrides, and writes into `.git/`, because each of them can change what a push does. It reads commands the way the shell does, so text in a commit message or PR body never triggers it. It fails closed: a command that uses shell syntax it can't follow (`$'…'`, `((`, an unquoted heredoc that expands, `xargs git`, a shell reading stdin, or a glob, brace or `$VAR` in a checked command) is blocked, so write such commands out plainly. The guard is there to catch mistakes, not to contain an agent that tries to get around it: it checks commands written in plain form, and deliberate obfuscation (or code that writes files itself, like `node -e`) is out of its reach. The boundary against that is the `main` ruleset on GitHub. Never write a review record any other way.

The `formfusion/native-validation` lint rule catches the mechanical part of Goal 3. The validation reviewer covers what lint can't see, such as a feature that checks values in JS instead of through a pattern, or validity that goes stale after `setFieldValue` or a reset.

## Commit conventions

Releases are generated from commit messages by Release Please, so commits **must** follow [Conventional Commits](https://www.conventionalcommits.org/) with **lowercase** types: `type: short imperative description`, with no trailing period and an optional body. Older history uses capitalized types (`Fix:`, `Feat:`). Don't copy that style. Commit messages never contain a `Co-authored-by:` trailer, for people or for AI tools. Merge commits and git's default revert message (`Revert "fix: …"`) are accepted as they are.

| Type        | Use for                                | Release effect |
| ----------- | -------------------------------------- | -------------- |
| `feat:`     | New feature or public API              | minor          |
| `fix:`      | Bug fix (including types/a11y fixes)   | patch          |
| `perf:`     | Performance improvement                | patch          |
| `docs:`     | README / documentation only            | none           |
| `style:`    | CSS / visual-only changes              | none           |
| `refactor:` | Refactor without behavior change       | none           |
| `test:`     | Tests only                             | none           |
| `build:`    | Build output, bundling, dependencies   | none           |
| `ci:`       | GitHub Actions / release configuration | none           |
| `chore:`    | Other maintenance                      | none           |

For a breaking change, use `feat!:` / `fix!:` or add a `BREAKING CHANGE:` footer. That triggers a major release, so prefer a deprecated alias over a break.

Examples:

- `feat: allow combining multiple validation patterns`
- `fix: Select id fallback and packaging nits`
- `build: target es2018 for the browser bundles`

Keep commits focused. Never commit `node_modules`, `.history`, `coverage`, `AUDIT.md` or the build output (`/index.js`, `/index.mjs`, `/style.css`).

## Branches, versioning and releases

- Work on a branch, never directly on `main`. Name branches `type/topic` using the commit types, e.g. `feat/field-level-state`, `fix/select-crash`, `ci/release-please`. Release Please decides versions, so branch names don't. The one exception is a release branch, `release/x.y.z`, which collects several changes for one planned release (e.g. `release/2.0.0`). Keep its commits conventional, and its version must match what those commits produce: any breaking change means a major release.
- `main` is protected by a repository ruleset: no direct pushes (except repository admins in an emergency), no force pushes, no deletion. Squash merges are disabled.
- Merge through pull requests, with a **merge commit or rebase merge**, so every conventional commit reaches `main` and shows up in the changelog. Give a merge commit a plain, non-conventional title (e.g. `Release 2.0.0: …`), so it doesn't add a duplicate changelog entry.
- **Releases are automated by Release Please** (`.github/workflows/release-please.yml`, `release-please-config.json`, `.release-please-manifest.json`):
  1. Every push to `main` updates an open release PR that bumps `package.json`, `.release-please-manifest.json` and `CHANGELOG.md` based on the commits.
  2. Merging the release PR creates the `vX.Y.Z` tag and GitHub release, then calls `.github/workflows/publish.yml`. That workflow runs CI, checks that the tag matches `package.json`, builds, and runs `npm publish --provenance` through npm OIDC trusted publishing (no token) in the `npm` environment.
  - **Don't bump `version` or edit `CHANGELOG.md` by hand.** Release Please owns both.
  - Release Please opens its PR with the default `GITHUB_TOKEN`, so the repository setting **Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests"** must stay on. Without it the run fails with `GitHub Actions is not permitted to create or approve pull requests`. PRs opened with `GITHUB_TOKEN` don't trigger other workflows, so CI doesn't run on the release PR. Its commits were already checked on `main`.
  - Keep workflow actions on versions that run on Node 24 (`actions/checkout@v5`, `actions/setup-node@v5`, `googleapis/release-please-action@v5`).
  - `publish.yml` only runs when `release-please.yml` calls it. npm's trusted publisher is configured for `release-please.yml`, so if you rename that file, update the setting on npmjs.com too. To recover a failed publish, re-run the failed jobs of that Release Please run from the Actions tab. A re-run checks the same commit again, so if the failure is in the repository (e.g. a check fails), first merge the fix into `main`. If nothing reached npm, delete that GitHub release and its tag, and change the release PR's label from `autorelease: tagged` to `autorelease: pending`. The next push to `main` then creates the release again and publishes it. Don't push tags by hand or add other triggers to `publish.yml`, because npm will reject them.
- Commit `package-lock.json` along with any dependency change, and keep it portable (CI runs `npm ci` on Linux with the latest Node 24 and npm). **Regenerate the lockfile only with npm 12 or newer** (`npm -v`). Older npm drops the optional `@emnapi/core` / `@emnapi/runtime` peer entries, and then `npm ci` in CI fails with `Missing: @emnapi/... from lock file`. Before you push a lockfile change, check it with `npx npm@latest ci`.
- Only the files listed in `package.json` → `files` ship to npm. Update that list and `exports` if you add a published artifact.
