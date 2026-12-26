// Servidor estático mínimo, sem dependências. Uso: npm start
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
};
// Só o que o jogo usa é servido para a rede.
const PUBLIC = /^\/(index\.html|sw\.js|manifest\.webmanifest|(css|icons|js|vendor)\/[\w./-]+)$/;
const zipped = new Map(); // arquivo -> versão já compactada; refaz quando o arquivo muda

createServer(async (req, res) => {
  try {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path === '/') path = '/index.html';
    const file = resolve(ROOT, '.' + path);
    if (!PUBLIC.test(path) || !file.startsWith(ROOT + sep)) throw new Error('fora da lista');
    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || ''), { mtimeMs, size } = await stat(file), tag = `"${mtimeMs}-${size}"`;
    if (req.headers['if-none-match'] === tag) return res.writeHead(304, { ETag: tag, 'Cache-Control': 'no-cache' }).end();
    let body;
    if (gzip && zipped.get(file)?.tag === tag) body = zipped.get(file).body;
    else {
      body = await readFile(file);
      if (gzip) zipped.set(file, { tag, body: body = gzipSync(body) });
    }
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      ETag: tag,
      Vary: 'Accept-Encoding',
      ...(gzip && { 'Content-Encoding': 'gzip' }),
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('Não encontrado');
  }
}).listen(PORT, () => {
  console.log(`\n  Neste computador:  http://localhost:${PORT}`);
  for (const list of Object.values(networkInterfaces())) {
    for (const n of list) {
      if (n.family === 'IPv4' && !n.internal) console.log(`  No celular (Wi-Fi): http://${n.address}:${PORT}`);
    }
  }
  console.log('\n  Ctrl+C para parar.\n');
});
