## What and why

<!-- What changes, and why. Link the issue if there is one. -->

## Goals

<!-- AGENTS.md → Goals. Tick each goal this change keeps. If it works against one, explain why here. -->

- [ ] Minimal re-renders, field-level only (render-count tests in `src/__tests__/renders/` pass)
- [ ] Native validation stays the source of truth
- [ ] Accessibility stays correct (labels, `aria-invalid`, `aria-errormessage`, `aria-describedby`)
- [ ] Zero dependencies

## Bundle size

<!-- Paste the table from `npm run build && npm run check-package`. Justify growth over ~0.5 KB gzip. -->

| File      | Before (gzip) | After (gzip) |
| --------- | ------------: | -----------: |
| index.mjs |               |              |
| style.css |               |              |

## Public API

- [ ] No public API change
- [ ] Public API changed: `src/index.js`, `index.d.ts` and the README are updated, and nothing is removed or renamed without a deprecated alias

## Docs

<!--
Required when this PR adds a feature, prop, type, rule or message, or changes the public API
(`npm run docs-impact` tells you, and the Docs check enforces it). Keep one line:
Docs: https://github.com/mitevskasara/formfusion-docs/pull/<number>
Docs: not needed, <why the docs pages stay correct>
-->

Docs:
