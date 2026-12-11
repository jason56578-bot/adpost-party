// 尾牙打魔王：靜態檔案 + 排行榜 API（不需要安裝任何套件）
// 啟動：node server.js
// 清空排行榜：停掉伺服器、刪除 data/scores.json、再啟動

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 8123;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'scores.json');

const MIN_MS = 5000;              // 低於這個秒數的成績視為無效
const MAX_MS = 30 * 60 * 1000;
const TOP_N = 50;
const NAME_MAX = 12;
const BODY_MAX = 2048;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
};

// ===== 成績資料：playerId -> { name, time(毫秒), at } =====
let players = {};
try {
  players = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
} catch (err) {
  if (err.code !== 'ENOENT') console.error('讀取成績檔失敗，從空白開始：', err.message);
  players = {};
}

let saveTimer = null;
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = DATA_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(players));
      fs.renameSync(tmp, DATA_FILE);
    } catch (err) {
      console.error('寫入成績檔失敗：', err.message);
    }
  }, 200);
}

function buildView(playerId) {
  const all = Object.keys(players)
    .map((id) => ({ id, name: players[id].name, time: players[id].time, at: players[id].at }))
    .sort((a, b) => a.time - b.time || a.at - b.at);
  const top = all.slice(0, TOP_N).map((p, i) => ({
    rank: i + 1,
    name: p.name,
    time: p.time,
    me: p.id === playerId,
  }));
  const idx = playerId ? all.findIndex((p) => p.id === playerId) : -1;
  const me = idx >= 0 ? { rank: idx + 1, name: all[idx].name, time: all[idx].time } : null;
  return { total: all.length, top, me };
}

function cleanName(raw) {
  const s = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return Array.from(s).slice(0, NAME_MAX).join('');
}

function validId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{8,40}$/.test(id);
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function handleSubmit(req, res) {
  let size = 0;
  const chunks = [];
  let aborted = false;
  req.on('data', (c) => {
    if (aborted) return;
    size += c.length;
    if (size > BODY_MAX) {
      aborted = true;
      sendJson(res, 413, { error: 'too large' });
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on('end', () => {
    if (aborted) return;
    let data;
    try {
      data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (err) {
      return sendJson(res, 400, { error: 'bad json' });
    }
    if (!data || typeof data !== 'object') return sendJson(res, 400, { error: 'bad body' });

    const id = data.playerId;
    const name = cleanName(data.name);
    const time = Math.round(Number(data.time));
    if (!validId(id)) return sendJson(res, 400, { error: 'bad playerId' });
    if (!name) return sendJson(res, 400, { error: 'bad name' });
    if (!Number.isFinite(time) || time < MIN_MS || time > MAX_MS) {
      return sendJson(res, 400, { error: 'bad time' });
    }

    const prev = Object.prototype.hasOwnProperty.call(players, id) ? players[id] : null;
    const improved = !prev || time < prev.time;
    if (improved) {
      players[id] = { name, time, at: Date.now() };
    } else {
      prev.name = name;
    }
    saveSoon();

    const view = buildView(id);
    view.improved = improved;
    view.submitted = time;
    sendJson(res, 200, view);
  });
}

function serveStatic(urlPath, res) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath);
  } catch (err) {
    res.writeHead(400);
    return res.end('Bad request');
  }
  if (rel === '/') rel = '/index.html';
  if (rel === '/board') rel = '/board.html';

  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!type) {
    res.writeHead(404);
    return res.end('Not found');
  }
  fs.readFile(file, (err, buf) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/scores') {
    if (req.method === 'GET') {
      const player = url.searchParams.get('player');
      return sendJson(res, 200, buildView(validId(player) ? player : null));
    }
    if (req.method === 'POST') return handleSubmit(req, res);
    res.writeHead(405);
    return res.end('Method not allowed');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    return res.end('Method not allowed');
  }
  serveStatic(url.pathname, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('尾牙打魔王 伺服器已啟動');
  console.log('  本機：       http://localhost:' + PORT);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const n of nets[name]) {
      if (n.family === 'IPv4' && !n.internal) {
        console.log('  手機（同 Wi-Fi）： http://' + n.address + ':' + PORT);
        console.log('  大螢幕排行榜：    http://' + n.address + ':' + PORT + '/board');
      }
    }
  }
});
