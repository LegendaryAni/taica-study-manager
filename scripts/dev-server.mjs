// 本機開發用伺服器：提供靜態檔，並把 /api/plan 轉給 Vercel 函式
// MOCK_AI=1 時改回傳固定的假資料，不需要 API 金鑰也能測 AI 流程
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const handler = require('../api/plan.js');
const port = Number(process.env.PORT || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf' };

function shiftDays(today, days) {
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

function mockPlan(body) {
  const today = body.today;
  return {
    source: 'ai',
    model: 'mock',
    summary: '模擬資料：三天讀範圍，最後一天總複習。',
    tasks: [
      { title: '微積分第 5 章：課本習題', due: today, category: 'study' },
      { title: '微積分第 6 章：例題與筆記', due: shiftDays(today, 1), category: 'study' },
      { title: '微積分第 7 章：考古題', due: shiftDays(today, 2), category: 'study' },
      { title: '微積分期末考', due: shiftDays(today, 3), category: 'exam' },
    ],
  };
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/plan') {
    req.body = await readBody(req);
    if (process.env.MOCK_AI === '1' && req.method === 'POST' && req.body?.goal) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(mockPlan(req.body)));
    }
    if (process.env.MOCK_AI === 'error') {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'AI 服務暫時沒有回應。' }));
    }
    const shim = {
      status(code) { res.statusCode = code; return shim; },
      setHeader: (name, value) => res.setHeader(name, value),
      json(data) { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); return shim; },
    };
    return handler(req, shim);
  }

  const path = normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^([/\\])+/, '');
  if (path.startsWith('..') || path.startsWith('api') || path.startsWith('scripts') || path.startsWith('tests')) {
    res.writeHead(404);
    return res.end('Not found');
  }
  try {
    const file = await readFile(join(root, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`dev server: http://127.0.0.1:${port} (MOCK_AI=${process.env.MOCK_AI || 'off'})`);
});
