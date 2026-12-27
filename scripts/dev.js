import { spawn } from 'node:child_process';

const kids = [];

function run(command, args, extraEnv = {}) {
  const child = spawn(command, args, {
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
    shell: process.platform === 'win32',
  });
  kids.push(child);
  child.on('exit', (code) => {
    if (code && code !== 0) shutdown(code);
  });
  return child;
}

function shutdown(code = 0) {
  for (const child of kids) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

run(process.execPath, ['server/index.js'], {
  HOST: process.env.HOST || '127.0.0.1',
  PORT: process.env.PORT || '9002',
});
run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite']);
