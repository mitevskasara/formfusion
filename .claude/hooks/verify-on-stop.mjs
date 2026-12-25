import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const input = JSON.parse(readFileSync(0, 'utf8'));
if (input.stop_hook_active) process.exit(0);

const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const changedFiles = execFileSync(
  'git',
  ['status', '--porcelain', '--untracked-files=all'],
  { cwd: projectDir, encoding: 'utf8' }
)
  .split('\n')
  .map((line) => line.slice(3).trim())
  .filter(Boolean);

const CHECKED =
  /^(src\/|scripts\/|\.claude\/hooks\/|index\.d\.ts$|[^/]+\.(json|mjs|js)$)/;
if (!changedFiles.some((file) => CHECKED.test(file))) process.exit(0);

const touchesSource = changedFiles.some((file) => file.startsWith('src/'));
const checks = [
  'lint',
  'typecheck',
  'check-format',
  'test',
  'test:tooling',
  ...(touchesSource ? ['build', 'check-package'] : []),
];

const failures = [];
for (const check of checks) {
  const result = spawnSync('npm', ['run', '--silent', check], {
    cwd: projectDir,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    const output = `${result.stdout}${result.stderr}`.trim().split('\n');
    failures.push(`npm run ${check} failed:\n${output.slice(-30).join('\n')}`);
  }
}

if (failures.length > 0) {
  console.error(
    `Checks fail on the working tree. Fix them before finishing (AGENTS.md → Commands):\n\n${failures.join('\n\n')}`
  );
  process.exit(2);
}
