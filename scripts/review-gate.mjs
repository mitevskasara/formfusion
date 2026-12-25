import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LIBRARY_CODE = /^src\/(?!__tests__\/)/;

const REVIEWERS = {
  'code-reviewer': [/./],
  'a11y-reviewer': [
    /^src\/components\//,
    /^src\/style\.css$/,
    /^src\/utils\/(useConnect|validationProps|validate)\.js$/,
    /^src\/hooks\/useFormHelpers\.js$/,
  ],
  'performance-reviewer': [LIBRARY_CODE, /^package\.json$/, /^esbuild\.js$/],
  'security-reviewer': [
    /^src\/constants\/(regex|patterns)\.js$/,
    /^src\/utils\/(combine|helpers|validate|mask)\.js$/,
    /^src\/components\//,
    /^package(-lock)?\.json$/,
    /^\.github\//,
    /^\.githooks\//,
    /^\.claude\//,
    /^scripts\//,
  ],
  'validation-reviewer': [
    /^src\/constants\//,
    /^src\/components\//,
    /^src\/hooks\//,
    /^src\/utils\/(validate|validationProps|combine|mask|useConnect)\.js$/,
  ],
};

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const plan = (
  base = git('merge-base', 'origin/main', 'HEAD'),
  head = 'HEAD'
) => {
  const headSha = git('rev-parse', head);
  const files = git('diff', '--name-only', `${base}...${headSha}`)
    .split('\n')
    .filter(Boolean);
  const reviewers = Object.keys(REVIEWERS).filter((reviewer) =>
    files.some((file) =>
      REVIEWERS[reviewer].some((pattern) => pattern.test(file))
    )
  );
  return { base: git('rev-parse', base), head: headSha, files, reviewers };
};

const markerPath = (sha) => {
  const dir = git('rev-parse', '--git-path', 'formfusion-review');
  return { dir, file: join(dir, `${sha}.json`) };
};

const record = (verdicts) => {
  const current = plan();
  const passed = Object.fromEntries(
    verdicts.map((verdict) => verdict.split('='))
  );
  const missing = current.reviewers.filter(
    (reviewer) => passed[reviewer] !== 'pass'
  );
  if (missing.length > 0) {
    return [
      `Not every required reviewer passed: ${missing.join(', ')}. Fix their blocking findings and review again.`,
    ];
  }
  if (git('status', '--porcelain', '--untracked-files=no') !== '') {
    return ['Commit your changes first: the review covers the pushed commit.'];
  }
  const { dir, file } = markerPath(current.head);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    file,
    `${JSON.stringify({ ...current, verdicts: passed, at: new Date().toISOString() }, null, 2)}\n`
  );
  console.log(`Review recorded for ${current.head.slice(0, 7)}.`);
  return [];
};

const check = () => {
  const head = git('rev-parse', 'HEAD');
  if (existsSync(markerPath(head).file)) return [];
  return [
    `${head.slice(0, 7)} has not passed review. Run the review-branch skill (/review-branch) before pushing or opening a PR.`,
  ];
};

const [command, ...args] = process.argv.slice(2);
const commands = {
  plan: () => {
    console.log(JSON.stringify(plan(...args), null, 2));
    return [];
  },
  record: () => record(args),
  check,
};

if (!commands[command]) {
  console.error(
    'Usage: node scripts/review-gate.mjs <plan [base] [head]|record <reviewer>=pass…|check>'
  );
  process.exit(1);
}

const problems = commands[command]();
if (problems.length > 0) {
  console.error(problems.map((problem) => `✖ ${problem}`).join('\n'));
  process.exit(1);
}
