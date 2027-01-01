import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const assets = new Map([
  ['/', './index.html'],
  ['/scene.js', './scene.js'],
  ['/scene-ir.js', './scene-ir.js'],
  ...['stone-piece', 'kit', 'rock'].map(name => [
    `/adapters/threejs/forms/${name}.js`, `../../adapters/threejs/forms/${name}.js`,
  ]),
  ['/adapters/threejs/detail/scene-gpu-account.js',
    '../../adapters/threejs/detail/scene-gpu-account.js'],
  ...['material-router','nature','built','organic','extended'].map(name => [
    '/adapters/threejs/materials/'+name+'.js','../../adapters/threejs/materials/'+name+'.js',
  ]),
  ...['density-budget','uv-pole','instance-gradient','assembly-frames', 'material-light-runtime', 'structure-runtime', 'generation-quality', 'engine-kernels'].map(name => [
    `/adapters/threejs/detail/${name}.js`,
    `../../adapters/threejs/detail/${name}.js`,
  ]),
  ...['pbr-texture', 'shadow-system', 'lighting', 'contact-patch', 'gi-system', 'specular-aa'].map(name => [
    '/adapters/threejs/systems/' + name + '.js', '../../adapters/threejs/systems/' + name + '.js',
  ]),
]);
export function studyServer(localThree) {
  const threeURL = 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';

  return createServer(async (request, response) => {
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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // PORT 可固定端口，供 gpu-verify --scene URL 直接引用。
  const server = studyServer(process.argv[2]);
  server.listen(Number(process.env.PORT) || 0, '127.0.0.1', () => {
    console.log(`http://127.0.0.1:${server.address().port}/`);
  });
}
