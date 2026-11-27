import { spawn } from 'node:child_process';
import { startStudioServer } from '../server/server.mjs';

const studio = await startStudioServer({ port: 4319 });
console.log(`API Studio server ready on ${studio.url}`);

const vite = spawn('npx', ['vite', '--port', '5173'], { stdio: 'inherit', shell: process.platform === 'win32' });
vite.on('exit', async (code) => {
  await studio.close();
  process.exit(code ?? 0);
});
