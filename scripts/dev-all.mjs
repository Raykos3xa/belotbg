import { spawn } from 'node:child_process';

// Стартира едновременно Vite (клиент) и онлайн сървъра за разработка.
//   npm run dev:online
// Клиентът е на http://localhost:5180, WebSocket заявките се проксират към :8787.
const children = [
  spawn('tsx watch server/index.ts', { stdio: 'inherit', shell: true }),
  spawn('vite', { stdio: 'inherit', shell: true }),
];

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
  setTimeout(() => process.exit(code), 200);
}

for (const child of children) {
  child.on('exit', (code) => {
    if (!stopping && code && code !== 0) stop(code);
  });
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
