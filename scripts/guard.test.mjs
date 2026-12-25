import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const GUARD = resolve('.claude/hooks/guard.mjs');
const BRANCH = 'fix/demo';
const SKIP_HOOKS = ['--no', 'verify'].join('-');
const REVIEW_DIR = ['formfusion', 'review'].join('-');
const REVIEW_RECORD = ['.git', REVIEW_DIR, 'abc.json'].join('/');
const HOOKS_PATH = ['core', 'hooksPath'].join('.');

const bash = (command) => ({ tool_name: 'Bash', tool_input: { command } });
const edit = (file_path) => ({ tool_name: 'Edit', tool_input: { file_path } });

const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
);

let repo;

const guard = (input) =>
  spawnSync('node', [GUARD], {
    input: JSON.stringify(input),
    env: { ...env, CLAUDE_PROJECT_DIR: repo },
    encoding: 'utf8',
  }).status;

const git = (...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { cwd: repo, env, encoding: 'utf8' }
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
    ['reading the package version', bash('npm view formfusion version'), 0],
    [
      'abbreviating the option that skips hooks',
      bash(`git commit ${SKIP_HOOKS.slice(0, 9)} -m x`),
      2,
    ],
    [
      'a commit message that mentions blocked commands',
      bash(`git commit -m "docs: never run ${SKIP_HOOKS} or npm publish"`),
      0,
    ],
    [
      'a heredoc commit message that mentions blocked commands',
      bash(`git commit -F - <<'EOF'\nci: block git push origin main\nEOF`),
      0,
    ],
    ['reading the hooks path', bash(`git config --get ${HOOKS_PATH}`), 0],
    ['setting the hooks path', bash(`git config ${HOOKS_PATH} /dev/null`), 2],
    [
      'overriding git config through the environment',
      bash('GIT_CONFIG_COUNT=1 git commit -m x'),
      2,
    ],
    ['searching for review records', bash(`grep -rn ${REVIEW_DIR} scripts`), 0],
    [
      'writing a review record with the name split by quotes',
      bash(
        `echo {} > .git/${REVIEW_DIR.slice(0, 13)}""${REVIEW_DIR.slice(13)}/x.json`
      ),
      2,
    ],
    ['copying into git internals with a glob', bash('cp x .git/form*/'), 2],
    ['defining a git alias', bash('git config alias.p push'), 2],
    [
      'pushing through an inline alias',
      bash('git -c alias.p=push p origin HEAD:main'),
      2,
    ],
    [
      'configuring a push target',
      bash('git config remote.origin.push HEAD:main'),
      2,
    ],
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
        { cwd: repo, env }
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
      ['pushing main with a quoted git', bash('"git" push origin main'), 2],
      [
        'mirroring with an abbreviated option',
        bash('git push --mir origin'),
        2,
      ],
      [
        'pushing tags with an abbreviated option',
        bash('git push --tag origin'),
        2,
      ],
      [
        'force-pushing with bundled flags',
        bash(`git push -fu origin ${BRANCH}`),
        2,
      ],
      [
        'opening a PR from another branch',
        bash('gh pr create --head other'),
        2,
      ],
      [
        'a PR body that mentions blocked commands',
        bash(
          `gh pr create --title x --body "blocks npm publish and ${SKIP_HOOKS}"`
        ),
        0,
      ],
      [
        'a PR body from a heredoc',
        bash(
          `gh pr create --title x --body "$(cat <<'EOF'\nDon't push main.\nEOF\n)"`
        ),
        0,
      ],
    ]);

    it('blocks a push while remote.<name>.push or .mirror is configured', () => {
      for (const key of ['remote.origin.push', 'remote.origin.mirror']) {
        git('config', key, key.endsWith('push') ? 'HEAD:main' : 'true');
        try {
          assert.equal(guard(bash('git push')), 2);
        } finally {
          git('config', '--unset', key);
        }
      }
    });
  });

  describe('shell syntax the guard cannot follow', () => {
    expectations([
      [
        "$'…' quoting that hides a command",
        bash(`echo $'a\\' ' ; git push --force origin HEAD:main #'`),
        2,
      ],
      [
        'a substitution in an unquoted heredoc',
        bash('cat <<EOF\n$(npm publish)\nEOF'),
        2,
      ],
      ['an unquoted heredoc without expansions', bash('cat <<EOF\nx\nEOF'), 0],
      ['<< inside (( ))', bash('(( x = 1<<EOF ))\nnpm publish'), 2],
      ['a brace-expanded command', bash('{git,push,origin,HEAD:main}'), 2],
      ['a globbed command name', bash('/usr/bin/gi? push origin HEAD:main'), 2],
      ['a zsh =command', bash('=git push origin HEAD:main'), 2],
      ['a brace-expanded argument', bash(`git commit {${SKIP_HOOKS},-m} x`), 2],
      ['an argument from a variable', bash('npm $CMD'), 2],
      [
        'a review record path from variables',
        bash(`G=.git; F=${REVIEW_DIR}; cp /tmp/a.json $G/$F/`),
        2,
      ],
      ['git through xargs', bash('echo push origin main | xargs git'), 2],
      [
        'a shell reading stdin',
        bash("bash <<'EOF'\ngit push origin HEAD:main\nEOF"),
        2,
      ],
      [
        'a value that looks like a read',
        bash(`git config ${HOOKS_PATH} get`),
        2,
      ],
      [
        'a mirror setting',
        bash('git -c remote.origin.mirror=true push origin'),
        2,
      ],
      ['a mirror remote', bash('git remote add --mirror=push other x'), 2],
      ['another HOME for git', bash('HOME=/tmp/x git push'), 2],
      [
        'an unquoted message variable that splits into options',
        bash(`V='x ${SKIP_HOOKS}'; git commit -m $V`),
        2,
      ],
      [
        'an unquoted variable in --message=',
        bash(`V='x ${SKIP_HOOKS}'; git commit --message=$V`),
        2,
      ],
      ['a quoted --message= variable', bash('git commit --message="$M"'), 0],
      ['a quoted message variable', bash('git commit -m "$MESSAGE"'), 0],
      ['a config include', bash('git -c include.path=/tmp/cfg commit'), 2],
      [
        'removing the core section',
        bash('git config --remove-section core'),
        2,
      ],
      [
        'a commit message from a quoted heredoc',
        bash(
          `git commit -m "$(cat <<'EOF'\nfix: x\n\nDon't run npm publish.\nEOF\n)"`
        ),
        0,
      ],
      ['a glob in a command that is not checked', bash('ls src/*.js'), 0],
    ]);
  });
});
