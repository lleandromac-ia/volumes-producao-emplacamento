#!/usr/bin/env node
/**
 * Atualiza dados FENABRAVE (PDFs) e embute no painel-volumes.html
 * Uso: node update-dados.js [--years=2025,2026] [--only-fenabrave]
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { PDFParse } = require('pdf-parse');

const ROOT = __dirname;
const PDF_DIR = path.join(ROOT, 'fenabrave_pdfs');
const HTML_PATH = path.join(ROOT, 'painel-volumes.html');
const JSON_PATH = path.join(ROOT, 'fenabrave_modelos.json');

const MONTHS = {
  1: 'Janeiro', 2: 'Fevereiro', 3: 'Março', 4: 'Abril',
  5: 'Maio', 6: 'Junho', 7: 'Julho', 8: 'Agosto',
  9: 'Setembro', 10: 'Outubro', 11: 'Novembro', 12: 'Dezembro',
};
const MONTH_RE = '(Janeiro|Fevereiro|Mar[cç]o|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro)';

function request(method, url) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, {
      method,
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      rejectUnauthorized: false,
      timeout: 120000,
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return request(method, res.headers.location).then(resolve, reject);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks),
      }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

async function findPdf(year, month) {
  const mm = String(month).padStart(2, '0');
  for (const d of [2, 3, 4, 5, 6, 7, 1, 8, 9, 10]) {
    const dd = String(d).padStart(2, '0');
    const name = `${year}_${mm}_${dd}.pdf`;
    const url = `https://www.fenabrave.org.br/portal/files/${name}`;
    try {
      const head = await request('HEAD', url);
      if (head.status === 200) {
        const len = Number(head.headers['content-length'] || 0);
        if (len > 10000 || !head.headers['content-length']) {
          return { url, name, year, month, day: d };
        }
      }
    } catch (_) { /* next */ }
  }
  return null;
}

function parseNum(s) {
  return Number(String(s).replace(/\./g, '').replace(',', '.'));
}

function normalizeSegment(raw) {
  const u = raw.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().trim();
  if (u.includes('AUTOMOV') && u.includes('COMERCIAIS')) return 'Automóveis + Comerciais leves';
  if (u.includes('AUTOMOV')) return 'Automóveis';
  if (u.includes('COMERCIAIS')) return 'Comerciais leves';
  if (u.includes('CAMINH')) return 'Caminhões';
  if (u.includes('NIBUS')) return 'Ônibus';
  if (u.includes('MOTO')) return 'Motos';
  return raw.trim();
}

function extractBlock(text, titleRe, { withShare = false, maxItems = 60 } = {}) {
  const m = text.match(titleRe);
  if (!m) return null;
  const slice = text.slice(m.index, m.index + 18000);
  const sections = {};
  let current = null;
  for (const line of slice.split(/\n/)) {
    const raw = line.trim();
    if (!raw) continue;
    if (/^(AUTOM[ÓO]VEIS(?:\s*\+\s*COMERCIAIS LEVES)?|COMERCIAIS LEVES|CAMINH[ÕO]ES|ÔNIBUS|ONIBUS|MOTOS)\b/i.test(raw) && raw.length < 50) {
      current = normalizeSegment(raw);
      if (!sections[current]) sections[current] = [];
      continue;
    }
    if (withShare) {
      const hit = raw.match(/^(\d+)[ºo°]?\s+(.+?)\s+([\d.]+)\s+(\d{1,2},\d{2})%$/);
      if (hit && current) {
        sections[current].push({
          pos: Number(hit[1]),
          marca: hit[2].replace(/\t/g, ' ').trim(),
          qtd: parseNum(hit[3]),
          share: Number(hit[4].replace(',', '.')),
        });
      }
    } else {
      const hit = raw.match(/^(\d+)[ºo°]?\s+(.+?)\s+([\d.]+)$/);
      if (hit && current) {
        const modeloFull = hit[2].replace(/\t/g, ' ').trim();
        if (/^(AUTOM|COMERCIAIS|CAMINH|ONIBUS|ÔNIBUS|MOTOS)/i.test(modeloFull)) continue;
        if (!modeloFull.includes('/') && !/[A-Z]{2,}/.test(modeloFull)) continue;
        const parts = modeloFull.split('/');
        sections[current].push({
          pos: Number(hit[1]),
          marca: (parts[0] || '').trim(),
          modelo: parts.length > 1 ? parts.slice(1).join('/').trim() : modeloFull,
          modeloFull,
          qtd: parseNum(hit[3]),
        });
      }
    }
    const filled = Object.values(sections).filter((a) => a.length > 0);
    if (filled.length >= 2 && filled.every((a) => a.length >= 10) && /-- \d+ of \d+ --/.test(raw)) break;
    if (Object.values(sections).some((a) => a.length >= maxItems) && /-- \d+ of \d+ --/.test(raw)) break;
  }
  return Object.keys(sections).length ? sections : null;
}

function extractResumo(text) {
  const pick = (label) => {
    const re = new RegExp(label + '\\s+([\\d\\.]+)\\s+([\\d\\.]+)\\s+([\\d\\.]+)\\s+([\\d\\.]+)\\s+([\\d\\.]+)', 'i');
    const m = text.match(re);
    if (!m) return null;
    return {
      mes: parseNum(m[1]), mesAnt: parseNum(m[2]), ytd: parseNum(m[3]), ytdAntAno: parseNum(m[5]),
    };
  };
  return {
    autos: pick('A\\) Autos'),
    comerciaisLeves: pick('B\\) Com\\. Leves'),
    caminhoes: pick('C\\) Caminh[õo]es'),
    onibus: pick('D\\) [ÔO]nibus'),
    motos: pick('E\\) Motos'),
    implementos: pick('F\\) Impl\\. Rod\\.'),
    outros: pick('Outros'),
    subtotalAutoveiculos: pick('Subtotal'),
  };
}

async function parsePdf(filePath, meta) {
  const buf = fs.readFileSync(filePath);
  const parser = new PDFParse({ data: buf });
  const result = await parser.getText();
  const text = result.text || '';
  const monthName = MONTHS[meta.month];
  return {
    key: `${meta.year}-${String(meta.month).padStart(2, '0')}`,
    referencia: { ano: meta.year, mes: meta.month, label: `${monthName}/${meta.year}` },
    url: meta.url,
    arquivo: meta.name,
    resumo: extractResumo(text),
    rankingMes: extractBlock(text, new RegExp(`Ranking dos emplacamentos em ${MONTH_RE}\\/${meta.year}`, 'i')),
    rankingYtd: extractBlock(text, new RegExp(`Ranking dos emplacamentos acumulados at[eé] ${MONTH_RE}\\/${meta.year}`, 'i')),
    marcasMes: extractBlock(text, new RegExp(`Ranking por marca ${MONTH_RE}\\/${meta.year}`, 'i'), { withShare: true }),
    marcasYtd: extractBlock(text, new RegExp(`Ranking por marca acumulado at[eé] ${MONTH_RE}\\/${meta.year}`, 'i'), { withShare: true }),
  };
}

async function fetchAndParseYears(years) {
  fs.mkdirSync(PDF_DIR, { recursive: true });
  const found = [];
  const missing = [];
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  for (const year of years) {
    const maxMonth = year === currentYear ? currentMonth : 12;
    for (let month = 1; month <= maxMonth; month++) {
      const meta = await findPdf(year, month);
      if (meta) found.push(meta);
      else missing.push({ year, month });
    }
  }

  const months = [];
  for (const meta of found) {
    const dest = path.join(PDF_DIR, meta.name);
    if (!fs.existsSync(dest) || fs.statSync(dest).size < 100000) {
      const res = await request('GET', meta.url);
      if (res.status !== 200) continue;
      fs.writeFileSync(dest, res.body);
    }
    try {
      months.push(await parsePdf(dest, meta));
    } catch (e) {
      console.error('Parse fail', meta.name, e.message);
    }
  }

  months.sort((a, b) => a.key.localeCompare(b.key));
  return { found, missing, months };
}

function buildPayload(months, missing, years) {
  return {
    fonte: 'FENABRAVE — Informativo Emplacamentos',
    portal: 'https://www.fenabrave.org.br/portalv2/Conteudo/emplacamentos',
    atualizadoEm: new Date().toISOString().slice(0, 10),
    cobertura: {
      disponiveis: months.map((m) => m.key),
      ausentes: missing.map((m) => `${m.year}-${String(m.month).padStart(2, '0')}`),
      anos: years,
      nota: 'Meses ausentes = informativo ainda não publicado no site da FENABRAVE.',
    },
    meses: months,
    padrao: months[months.length - 1]?.key || null,
  };
}

function patchHtml(fenabrave) {
  if (!fs.existsSync(HTML_PATH)) {
    console.warn('painel-volumes.html não encontrado — apenas JSON atualizado');
    return;
  }
  let html = fs.readFileSync(HTML_PATH, 'utf8');
  const start = html.indexOf('<script id="DATA" type="application/json">');
  const end = html.indexOf('</script>', start);
  if (start < 0) throw new Error('Bloco DATA não encontrado em painel-volumes.html');
  const data = JSON.parse(html.slice(start + '<script id="DATA" type="application/json">'.length, end));
  data.fenabrave = fenabrave;
  data.atualizadoEm = fenabrave.atualizadoEm;
  const newBlock = '<script id="DATA" type="application/json">' +
    JSON.stringify(data).replace(/</g, '\\u003c') + '</script>';
  html = html.slice(0, start) + newBlock + html.slice(end + '</script>'.length);
  fs.writeFileSync(HTML_PATH, html);
}

async function runUpdate(options = {}) {
  const years = options.years || [new Date().getFullYear() - 1, new Date().getFullYear()];
  console.log('Atualizando FENABRAVE para anos:', years.join(', '));
  const { found, missing, months } = await fetchAndParseYears(years);
  if (!months.length) throw new Error('Nenhum PDF parseado com sucesso');
  const payload = buildPayload(months, missing, years);
  fs.writeFileSync(JSON_PATH, JSON.stringify(payload));
  patchHtml(payload);
  fs.writeFileSync(path.join(PDF_DIR, 'index.json'), JSON.stringify({ found, missing }, null, 2));
  console.log(`OK: ${months.length} meses · último ${payload.padrao} · ausentes ${missing.length}`);
  return payload;
}

if (require.main === module) {
  const argYears = process.argv.find((a) => a.startsWith('--years='));
  const years = argYears
    ? argYears.split('=')[1].split(',').map(Number)
    : [new Date().getFullYear() - 1, new Date().getFullYear()];
  runUpdate({ years }).catch((e) => {
    console.error('Falha:', e.message);
    process.exit(1);
  });
}

module.exports = { runUpdate };
