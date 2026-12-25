import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const projectDir = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const filePath = input.tool_input && input.tool_input.file_path;

if (!filePath || !existsSync(filePath)) process.exit(0);

const file = relative(projectDir, resolve(projectDir, filePath));
if (file.startsWith('..')) process.exit(0);

const bin = (name) => join(projectDir, 'node_modules', '.bin', name);
const run = (name, args) =>
  spawnSync(bin(name), args, { cwd: projectDir, encoding: 'utf8' });

run('prettier', ['--write', '--ignore-unknown', '--log-level', 'warn', file]);

if (/\.(m?js|jsx)$/.test(file)) {
  const lint = run('eslint', ['--no-warn-ignored', file]);
  if (lint.status !== 0) {
    console.error(`ESLint errors in ${file}:\n${lint.stdout}${lint.stderr}`);
    process.exit(2);
  }
}
