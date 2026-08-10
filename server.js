#!/usr/bin/env node
/**
 * Servidor local para o painel com atualização sob demanda.
 * Uso: node server.js
 * Abra: http://localhost:8080/painel-volumes.html
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { runUpdate } = require('./update-dados');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.pdf': 'application/pdf',
};

let updating = false;

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  if (url.pathname === '/api/status') {
    let fenabrave = null;
    try {
      fenabrave = JSON.parse(fs.readFileSync(path.join(ROOT, 'fenabrave_modelos.json'), 'utf8'));
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      updating,
      ultimoMes: fenabrave?.padrao || null,
      atualizadoEm: fenabrave?.atualizadoEm || null,
      totalMeses: fenabrave?.meses?.length || 0,
      cobertura: fenabrave?.cobertura || null,
    });
  }

  if (url.pathname === '/api/dados' && req.method === 'GET') {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'fenabrave_modelos.json'), 'utf8'));
      return sendJson(res, 200, { ok: true, fenabrave: data });
    } catch (e) {
      return sendJson(res, 404, { ok: false, error: 'fenabrave_modelos.json não encontrado' });
    }
  }

  if (url.pathname === '/api/atualizar' && req.method === 'POST') {
    if (updating) return sendJson(res, 409, { ok: false, error: 'Atualização já em andamento' });
    updating = true;
    try {
      const years = [new Date().getFullYear() - 1, new Date().getFullYear()];
      const fenabrave = await runUpdate({ years });
      sendJson(res, 200, {
        ok: true,
        message: `Dados atualizados (${fenabrave.meses.length} meses)`,
        fenabrave,
      });
    } catch (e) {
      sendJson(res, 500, { ok: false, error: e.message });
    } finally {
      updating = false;
    }
    return;
  }

  let filePath = path.join(ROOT, decodeURIComponent(url.pathname));
  if (url.pathname === '/') filePath = path.join(ROOT, 'painel-volumes.html');
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, () => {
  console.log(`Painel: http://localhost:${PORT}/painel-volumes.html`);
  console.log(`API:    POST http://localhost:${PORT}/api/atualizar`);
});
