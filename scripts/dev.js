// npm run dev: the game server on :3000 (restarts on change) and Vite on :5173.
import { spawn } from 'node:child_process';

const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });
const children = [
  run(['--watch', 'server/index.js']),
  run(['node_modules/vite/bin/vite.js', '--host']),
];
const stop = () => children.forEach((c) => c.kill());
children.forEach((c) => c.on('exit', stop));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
