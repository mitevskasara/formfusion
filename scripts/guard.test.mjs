import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const GUARD = resolve('.claude/hooks/guard.mjs');
const BRANCH = 'fix/demo';
const SKIP_HOOKS = ['--no', 'verify'].join('-');
const REVIEW_RECORD = ['.git', 'formfusion-review', 'abc.json'].join('/');
const HOOKS_PATH = ['core', 'hooksPath'].join('.');

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const edit = (file_path) => ({ tool_name: 'Edit', tool_input: { file_path } });

let repo;

const guard = (input) =>
  spawnSync('node', [GUARD], {
    input: JSON.stringify(input),
    env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
    encoding: 'utf8',
  }).status;

const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd: repo, encoding: 'utf8' }
  );

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'formfusion-guard-'));
  git('init', '--quiet', '--initial-branch=main');
  mkdirSync(join(repo, 'scripts'));
  cpSync('scripts/review-gate.mjs', join(repo, 'scripts/review-gate.mjs'));
  git('add', '.');
  git('commit', '--quiet', '--no-gpg-sign', '-m', 'chore: init');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  git('checkout', '--quiet', '-b', BRANCH);
  writeFileSync(join(repo, 'README.md'), 'demo\n');
  git('add', '.');
  git('commit', '--quiet', '--no-gpg-sign', '-m', 'docs: demo');
});

after(() => rmSync(repo, { recursive: true, force: true }));

const expectations = (cases) => {
  for (const [label, input, status] of cases) {
    it(`${status === 2 ? 'blocks' : 'allows'}: ${label}`, () => {
      assert.equal(guard(input), status);
    });
  }
};

describe('guard: files and commands', () => {
  expectations([
    ['editing a generated bundle', edit('index.mjs'), 2],
    ['editing the changelog', edit('CHANGELOG.md'), 2],
    ['writing a review record', edit(REVIEW_RECORD), 2],
    ['editing library code', edit('src/index.js'), 0],
    ['skipping hooks', bash(`git commit ${SKIP_HOOKS} -m x`), 2],
    [
      'skipping hooks inside bash -c',
      bash(`bash -c "git commit ${SKIP_HOOKS}"`),
      2,
    ],
    ['committing with -n', bash('git commit -nm "fix: x"'), 2],
    ['a message that mentions -n', bash('git commit -m "fix: run -n flag"'), 0],
    ['writing a quoted review record', bash(`echo {} > "${REVIEW_RECORD}"`), 2],
    [
      'disabling hooks with git -c',
      bash(`git -c ${HOOKS_PATH}=/dev/null commit`),
      2,
    ],
    ['pushing quoted main', bash('git push origin "main"'), 2],
    ['pushing to HEAD:main', bash('git push origin HEAD:main'), 2],
    [
      'force-pushing inside bash -c',
      bash('bash -c "git push --force origin x"'),
      2,
    ],
    ['publishing', bash('npm publish'), 2],
  ]);
});

describe('guard: review gate', () => {
  it('blocks a push before the review is recorded', () => {
    assert.equal(guard(bash('git push')), 2);
  });

  describe('after the review is recorded', () => {
    before(() => {
      execFileSync(
        'node',
        ['scripts/review-gate.mjs', 'record', 'code-reviewer=pass'],
        { cwd: repo }
      );
    });

    expectations([
      ['pushing the current branch', bash(`git push -u origin ${BRANCH}`), 0],
      ['pushing HEAD', bash('git push origin HEAD'), 0],
      ['opening a PR', bash('gh pr create --fill'), 0],
      [
        'committing and pushing in one command',
        bash('git commit -am "fix: x" && git push'),
        2,
      ],
      ['pushing from a subshell', bash('echo $(git push)'), 2],
      ['pushing another branch', bash('git push origin other'), 2],
      ['pushing all branches', bash('git push --all origin'), 2],
      ['deleting a remote branch', bash('git push origin --delete old'), 2],
    ]);
  });
});
