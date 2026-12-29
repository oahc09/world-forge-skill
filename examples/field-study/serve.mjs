import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([['/', './index.html'], ['/scene.js','./scene.js'], ['/model.js','./model.js']]);
for (const name of ['detail/assembly-frames','detail/scene-gpu-account',
  'detail/distribution-runtime','detail/material-light-runtime',
  'detail/generation-quality','systems/specular-aa','systems/environment-field','systems/ground-contact',
  'systems/contact-patch','systems/motion-system','systems/pbr-texture','materials/material-router',
  'materials/built','materials/organic','materials/extended','materials/nature']) {
  const path = '/adapters/threejs/' + name + '.js';
  files.set(path, '../..' + path);
}
const local = process.argv[2];
const server = createServer(async (req,res) => {
  const path = req.url.split('?')[0];
  if (path === '/three.module.js' && !local) {
    res.writeHead(302,{Location:'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js'}).end();
    return;
  }
  const file = path === '/three.module.js' ? local : files.has(path) && new URL(files.get(path),import.meta.url);
  if (!file) { res.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200,{'Content-Type':path === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8'}).end(body);
  } catch { res.writeHead(500).end('Asset unavailable'); }
});
// PORT 可固定端口, 供 gpu-verify --scene URL 直接引用。
server.listen(Number(process.env.PORT)||0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port+'/'));
