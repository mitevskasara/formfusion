import { existsSync, readFileSync, appendFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const GZIP_BUDGET_BYTES = {
  'index.mjs': 9200,
  'style.css': 1600,
};

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const failures = [];
const fail = (message) => failures.push(message);

if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) {
  fail(
    `package.json has runtime dependencies (${Object.keys(pkg.dependencies).join(', ')}). FormFusion ships with zero dependencies.`
  );
}

const peers = Object.keys(pkg.peerDependencies || {});
if (peers.length !== 1 || peers[0] !== 'react') {
  fail(`peerDependencies must be only react, found: ${peers.join(', ')}.`);
}

if (JSON.stringify(pkg.sideEffects) !== JSON.stringify(['*.css'])) {
  fail('sideEffects must be ["*.css"] so the bundle stays tree-shakeable.');
}

const rows = [];
for (const [file, budget] of Object.entries(GZIP_BUDGET_BYTES)) {
  if (!existsSync(file)) {
    fail(`${file} is missing: run npm run build first.`);
    continue;
  }
  const raw = readFileSync(file);
  const gzip = gzipSync(raw, { level: 9 }).length;
  rows.push({ file, raw: raw.length, gzip, budget });
  if (gzip > budget) {
    fail(
      `${file} is ${gzip} B gzip, over its ${budget} B budget. Shrink it, or raise GZIP_BUDGET_BYTES in scripts/check-package.mjs and justify the growth in the PR.`
    );
  }
}

const table = [
  '| File | Minified | Gzip | Budget |',
  '| --- | ---: | ---: | ---: |',
  ...rows.map(
    ({ file, raw, gzip, budget }) =>
      `| ${file} | ${raw} B | ${gzip} B | ${budget} B |`
  ),
].join('\n');

console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Bundle size\n\n${table}\n`
  );
}

if (failures.length > 0) {
  console.error(`\n${failures.map((message) => `✖ ${message}`).join('\n')}`);
  process.exit(1);
}
