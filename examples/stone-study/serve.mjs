import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const assets = new Map([
  ['/', './index.html'],
  ['/scene.js', './scene.js'],
  ['/scene-ir.js', './scene-ir.js'],
  ...['stone-piece', 'kit', 'rock'].map(name => [
    `/adapters/threejs/forms/${name}.js`, `../../adapters/threejs/forms/${name}.js`,
  ]),
  ['/adapters/threejs/detail/scene-gpu-account.js',
    '../../adapters/threejs/detail/scene-gpu-account.js'],
  ...['structure-runtime', 'generation-quality', 'engine-kernels'].map(name => [
    `/adapters/threejs/detail/${name}.js`,
    `../../adapters/threejs/detail/${name}.js`,
  ]),
]);
const localThree = process.argv[2];
const threeURL = 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';

const server = createServer(async (request, response) => {
  const path = request.url?.split('?')[0];
  if (request.method !== 'GET') {
    response.writeHead(405, { Allow: 'GET' }).end();
    return;
  }
  if (path === '/three.module.js' && !localThree) {
    response.writeHead(302, { Location: threeURL }).end();
    return;
  }
  const asset = assets.get(path);
  const file = path === '/three.module.js' ? localThree : asset && new URL(asset, import.meta.url);
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': path === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
    }).end(body);
  } catch {
    response.writeHead(500).end('Unable to read example asset');
  }
});

// PORT 可固定端口, 供 gpu-verify --scene URL 直接引用。
server.listen(Number(process.env.PORT) || 0, '127.0.0.1', () => {
  console.log(`http://127.0.0.1:${server.address().port}/`);
});
