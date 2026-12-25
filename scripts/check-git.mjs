import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TYPES = [
  'feat',
  'fix',
  'perf',
  'docs',
  'style',
  'refactor',
  'test',
  'build',
  'ci',
  'chore',
];
const HEADER = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9-]+\\))?!?: \\S`);
const MAX_HEADER_LENGTH = 100;
const CO_AUTHOR_TRAILER = /^\s*co-authored-by\s*:/i;
const BRANCH = new RegExp(`^(${TYPES.join('|')})/[a-z0-9][a-z0-9.-]*$`);
const RELEASE_BRANCH = /^release\/\d+\.\d+\.\d+$/;
const RELEASE_PLEASE_BRANCH = /^release-please--/;
const NEVER_COMMITTED = [
  /^index\.m?js$/,
  /^style\.css$/,
  /^CHANGELOG\.md$/,
  /^\.release-please-manifest\.json$/,
  /^AUDIT\.md$/,
  /^(node_modules|coverage|\.history)\//,
];

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

const commitMessageProblems = (message) => {
  const lines = message
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .trim()
    .split('\n');
  const header = lines[0] || '';
  const problems = lines
    .filter((line) => CO_AUTHOR_TRAILER.test(line))
    .map(
      (line) =>
        `"${line.trim()}": Co-authored-by trailers are not allowed. Remove the line.`
    );
  if (/^(Merge |Revert ")/.test(header)) return problems;
  if (!HEADER.test(header)) {
    problems.push(
      `"${header}" is not a Conventional Commit. Use "type: description" with a lowercase type from: ${TYPES.join(', ')}.`
    );
  }
  if (header.endsWith('.'))
    problems.push('The header must not end with a period.');
  if (header.length > MAX_HEADER_LENGTH) {
    problems.push(`The header is longer than ${MAX_HEADER_LENGTH} characters.`);
  }
  if (lines.length > 1 && lines[1].trim() !== '') {
    problems.push('Leave a blank line between the header and the body.');
  }
  return problems;
};

const branchProblems = (branch) => {
  if (branch === 'main') {
    return ['Never commit on main: create a type/topic branch first.'];
  }
  if (
    BRANCH.test(branch) ||
    RELEASE_BRANCH.test(branch) ||
    RELEASE_PLEASE_BRANCH.test(branch)
  ) {
    return [];
  }
  return [
    `Branch "${branch}" must be named type/topic (e.g. fix/select-crash) or release/x.y.z.`,
  ];
};

const stagedFileProblems = () =>
  git('diff', '--cached', '--name-only', '--diff-filter=ACMR')
    .split('\n')
    .filter((file) => NEVER_COMMITTED.some((pattern) => pattern.test(file)))
    .map(
      (file) =>
        `${file} must never be committed (generated, release-owned or local).`
    );

const commands = {
  'commit-msg': ([file]) => commitMessageProblems(readFileSync(file, 'utf8')),
  'pre-commit': () => [
    ...branchProblems(git('rev-parse', '--abbrev-ref', 'HEAD')),
    ...stagedFileProblems(),
  ],
  branch: ([branch = git('rev-parse', '--abbrev-ref', 'HEAD')]) =>
    branchProblems(branch),
  range: ([base, head]) =>
    git('rev-list', '--no-merges', `${base}..${head}`)
      .split('\n')
      .filter(Boolean)
      .flatMap((sha) =>
        commitMessageProblems(git('log', '-1', '--format=%B', sha)).map(
          (problem) => `${sha.slice(0, 7)}: ${problem}`
        )
      ),
};

const [command, ...args] = process.argv.slice(2);
if (!commands[command]) {
  console.error(
    `Usage: node scripts/check-git.mjs <${Object.keys(commands).join('|')}> [args]`
  );
  process.exit(1);
}

const problems = commands[command](args);
if (problems.length > 0) {
  console.error(problems.map((problem) => `✖ ${problem}`).join('\n'));
  console.error('See AGENTS.md → Commit conventions / Branches.');
  process.exit(1);
}
