// Mimics GitHub Pages: serves ./out under /Project-Tracker-/ and falls back to 404.html.
import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const BASE = process.env.BASE_PATH ?? '/Project-Tracker-'
const ROOT = join(process.cwd(), 'out')
const PORT = Number(process.env.PORT ?? 4173)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain', '.woff2': 'font/woff2', '.wasm': 'application/wasm' }

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  let p = decodeURIComponent(url.pathname)
  const send = async (file, status = 200) => {
    const body = await readFile(file)
    res.writeHead(status, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
    res.end(body)
  }
  try {
    if (!p.startsWith(BASE)) { res.writeHead(404); return res.end('Not found (outside base path, like GitHub Pages)') }
    p = normalize(p.slice(BASE.length) || '/').replace(/^(\.\.[/\\])+/, '')
    let file = join(ROOT, p)
    const s = await stat(file).catch(() => null)
    if (s?.isDirectory()) file = join(file, 'index.html')
    if (!(await stat(file).catch(() => null))) return send(join(ROOT, '404.html'), 404)
    return send(file)
  } catch { res.writeHead(500); res.end('error') }
}).listen(PORT, () => console.log(`Serving out/ at http://localhost:${PORT}${BASE}/`))
