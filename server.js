'use strict';
// 사막에서 살아남기 - 실시간 팀 게임 서버 (외부 패키지 없음, Node 18+)
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const G = require('./lib/game');

const PORT = Number(process.env.PORT) || 3000;
const ON_RAILWAY = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
// 공개 배포(Railway)에서는 기본 PIN을 쓰지 않는다. 설정이 없으면 무작위 PIN을 만들어 로그에 출력한다.
const HOST_PIN = String(process.env.HOST_PIN || (ON_RAILWAY ? String(crypto.randomInt(100000, 999999)) : '1130'));
const PIN_GENERATED = ON_RAILWAY && !process.env.HOST_PIN;
const MAX_PLAYERS = 300;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');
const PUBLIC = path.join(__dirname, 'public');
const TIMERS = { solo: 5 * 60, team: 20 * 60 }; // PPT: 혼자 5분, 팀 20분

// ------------------------------------------------------------------ 상태 저장
let state = G.newState();
try {
  const saved = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  state = Object.assign(G.newState(), saved);
} catch (_) { /* 처음 시작 */ }

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(state));
    } catch (e) { console.error('상태 저장 실패:', e.message); }
  }, 200);
}

// ------------------------------------------------------------------ 유틸
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);

function cleanName(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
}
function cleanNote(s) {
  return String(s || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 80);
}
function getPlayer(pid) {
  const p = state.players[String(pid || '')];
  if (!p) throw new HttpError(401, '참가 정보를 찾을 수 없어요. 다시 입장해 주세요.');
  return p;
}
function leaderOf(player) {
  const t = G.ensureTeam(state, player.team);
  if (t.leader !== player.id) throw new HttpError(403, '팀장만 할 수 있어요.');
  return t;
}
function ensureLeader(no) {
  const t = G.ensureTeam(state, no);
  const members = G.teamMembers(state, no);
  if (!members.length) { t.leader = null; return; }
  if (!t.leader || !state.players[t.leader] || state.players[t.leader].team !== no) t.leader = members[0].id;
}

function revealedItems() {
  // 단계별로 공개되는 정답(순위·이유)
  const lim = state.phase === 'debrief' ? 15
    : state.phase !== 'reveal' ? 0
      : [0, 4, 8, 15, 15, 15][state.revealStep] || 0;
  return G.ITEMS.filter((i) => i.rank <= lim).map((i) => ({ id: i.id, rank: i.rank, reason: i.reason }));
}
function resultsVisible() {
  return state.phase === 'debrief' || (state.phase === 'reveal' && state.revealStep >= 4);
}

function baseView() {
  const players = Object.values(state.players);
  return {
    now: Date.now(),
    phase: state.phase,
    revealStep: state.revealStep,
    phaseEndsAt: state.phaseEndsAt,
    teamCount: state.teamCount,
    teamNames: G.TEAM_NAMES,
    items: G.ITEMS.map(({ id, name, emoji }) => ({ id, name, emoji })),
    answers: revealedItems(),
    counts: {
      joined: players.length,
      soloSubmitted: players.filter((p) => G.isValidRanking(p.ranking)).length,
    },
  };
}

function participantView(pid) {
  const v = baseView();
  const p = state.players[String(pid || '')];
  if (!p) return { ...v, me: null };
  const t = G.ensureTeam(state, p.team);
  const members = G.teamMembers(state, p.team);
  const role = G.ROLES[G.roleIndexFor(state, p)];
  v.me = {
    id: p.id, name: p.name, team: p.team, teamName: G.TEAM_NAMES[(p.team - 1) % G.TEAM_NAMES.length],
    ranking: p.ranking, role,
    isLeader: t.leader === p.id,
  };
  v.team = {
    no: p.team,
    leader: t.leader,
    ranking: t.ranking,
    locked: t.locked,
    spoke: t.spoke,
    minority: t.minority,
    members: members.map((m) => ({
      id: m.id, name: m.name, isLeader: m.id === t.leader,
      submitted: G.isValidRanking(m.ranking), spoke: !!t.spoke[m.id],
    })),
  };
  if (resultsVisible()) {
    const r = G.computeResults(state);
    v.results = {
      teams: r.teams.map(slimTeam),
      me: r.players[p.id] || null,
      myTeam: r.teams.find((x) => x.no === p.team) ? slimTeam(r.teams.find((x) => x.no === p.team)) : null,
    };
  }
  return v;
}

function slimTeam(t) {
  return {
    no: t.no, name: t.name, place: t.place, memberCount: t.memberCount, submittedCount: t.submittedCount,
    teamErr: t.teamErr, indivAvg: t.indivAvg, indivBest: t.indivBest, improve: t.improve, beatBest: t.beatBest,
    best5: t.best5, A: t.A, B: t.B, C1: t.C1, C2: t.C2, total: t.total, ranking: t.ranking, complete: t.complete,
    spokeCount: t.spokeCount, minorityName: t.minority.name, minorityNote: t.minority.note, minorityOk: t.minority.ok !== false,
  };
}

function hostView() {
  const v = baseView();
  const teams = [];
  for (let no = 1; no <= state.teamCount; no += 1) {
    ensureLeader(no);
    const t = G.ensureTeam(state, no);
    const members = G.teamMembers(state, no);
    teams.push({
      no, name: G.TEAM_NAMES[(no - 1) % G.TEAM_NAMES.length],
      leader: t.leader, locked: t.locked,
      placed: t.ranking.length,
      minority: { pid: t.minority.pid, note: t.minority.note, ok: t.minority.ok, name: (state.players[t.minority.pid] || {}).name || null },
      members: members.map((m) => ({
        id: m.id, name: m.name, isLeader: m.id === t.leader,
        submitted: G.isValidRanking(m.ranking), spoke: !!t.spoke[m.id],
      })),
    });
  }
  v.teams = teams;
  if (resultsVisible()) {
    const r = G.computeResults(state);
    v.results = { teams: r.teams.map(slimTeam) };
  }
  return v;
}

// ------------------------------------------------------------------ API
const routes = {
  'GET /api/state': (q) => participantView(q.get('pid')),

  'POST /api/join': (_q, b) => {
    const name = cleanName(b.name);
    if (!name) throw bad('이름을 입력해 주세요.');
    if (!(b.pid && state.players[b.pid]) && Object.keys(state.players).length >= MAX_PLAYERS) throw bad('참가 인원이 가득 찼어요.');
    const team = Number(b.team);
    if (!Number.isInteger(team) || team < 1 || team > state.teamCount) throw bad('팀을 선택해 주세요.');
    // 같은 기기로 다시 입장하면 기존 정보를 유지
    let p = b.pid && state.players[b.pid];
    if (p) {
      const oldTeam = p.team;
      p.name = name;
      if (oldTeam !== team) {
        if (state.phase !== 'lobby' && state.phase !== 'story') throw bad('게임이 시작되어 팀을 바꿀 수 없어요.');
        p.team = team;
        ensureLeader(oldTeam);
      }
    } else {
      const id = crypto.randomBytes(8).toString('hex');
      p = { id, name, team, joinedAt: Date.now(), ranking: null, submittedAt: null };
      state.players[id] = p;
    }
    ensureLeader(team);
    save();
    return { pid: p.id };
  },

  'POST /api/solo': (_q, b) => {
    const p = getPlayer(b.pid);
    if (state.phase !== 'solo') throw bad('개인 순위 입력 시간이 아니에요.');
    if (!G.isValidRanking(b.ranking)) throw bad('15개 물건의 순위를 모두 정해 주세요.');
    p.ranking = b.ranking;
    p.submittedAt = Date.now();
    save();
    return { ok: true };
  },

  'POST /api/team/rank': (_q, b) => {
    const p = getPlayer(b.pid);
    const t = leaderOf(p);
    if (state.phase !== 'team') throw bad('팀 합의 시간이 아니에요.');
    if (t.locked) throw bad('이미 확정된 순위예요. 팀장이 "수정하기"를 눌러 주세요.');
    const r = Array.isArray(b.ranking) ? b.ranking : [];
    const seen = new Set();
    t.ranking = r.filter((id) => G.ANSWER[id] && !seen.has(id) && seen.add(id));
    save();
    return { ok: true };
  },

  'POST /api/team/lock': (_q, b) => {
    const p = getPlayer(b.pid);
    const t = leaderOf(p);
    if (state.phase !== 'team') throw bad('팀 합의 시간이 아니에요.');
    if (b.locked && !G.isValidRanking(t.ranking)) throw bad('15개 물건의 순위를 모두 정해야 확정할 수 있어요.');
    t.locked = !!b.locked;
    save();
    return { ok: true };
  },

  'POST /api/team/claim': (_q, b) => {
    const p = getPlayer(b.pid);
    const t = G.ensureTeam(state, p.team);
    t.leader = p.id;
    save();
    return { ok: true };
  },

  'POST /api/team/speak': (_q, b) => {
    const p = getPlayer(b.pid);
    const t = leaderOf(p);
    if (state.phase !== 'team') throw bad('팀 합의 시간이 아니에요.');
    const target = state.players[b.target];
    if (!target || target.team !== p.team) throw bad('팀원을 찾을 수 없어요.');
    if (b.value) t.spoke[target.id] = true; else delete t.spoke[target.id];
    save();
    return { ok: true };
  },

  'POST /api/team/minority': (_q, b) => {
    const p = getPlayer(b.pid);
    const t = leaderOf(p);
    if (state.phase !== 'team') throw bad('팀 합의 시간이 아니에요.');
    if (!b.target) {
      t.minority = { pid: null, note: '', ok: true };
    } else {
      const target = state.players[b.target];
      if (!target || target.team !== p.team) throw bad('팀원을 찾을 수 없어요.');
      t.minority = { pid: target.id, note: cleanNote(b.note), ok: true };
    }
    save();
    return { ok: true };
  },

  // ---------------------------------------------------------------- 진행자
  'GET /api/host/state': () => hostView(),

  'GET /api/host/info': () => {
    const urls = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const n of list || []) if (n.family === 'IPv4' && !n.internal) urls.push(`http://${n.address}:${PORT}`);
    }
    return { urls, port: PORT };
  },

  'POST /api/host/phase': (_q, b) => {
    let phase = b.phase;
    if (b.delta) {
      const i = G.PHASES.indexOf(state.phase) + Number(b.delta);
      phase = G.PHASES[Math.max(0, Math.min(G.PHASES.length - 1, i))];
    }
    if (!G.PHASES.includes(phase)) throw bad('알 수 없는 단계예요.');
    setPhase(phase);
    return hostView();
  },

  'POST /api/host/reveal': (_q, b) => {
    if (state.phase !== 'reveal') throw bad('정답 확인 단계가 아니에요.');
    const delta = Number(b.delta) || 0;
    state.revealStep = Math.max(0, Math.min(G.REVEAL_STEPS, state.revealStep + delta));
    save();
    return hostView();
  },

  'POST /api/host/timer': (_q, b) => {
    if (b.clear) state.phaseEndsAt = null;
    else if (b.add) state.phaseEndsAt = (state.phaseEndsAt && state.phaseEndsAt > Date.now() ? state.phaseEndsAt : Date.now()) + Number(b.add) * 1000;
    else if (b.seconds) state.phaseEndsAt = Date.now() + Number(b.seconds) * 1000;
    save();
    return hostView();
  },

  'POST /api/host/config': (_q, b) => {
    const n = Number(b.teamCount);
    if (!Number.isInteger(n) || n < 1 || n > 10) throw bad('팀 수는 1~10팀이에요.');
    state.teamCount = n;
    save();
    return hostView();
  },

  'POST /api/host/minority': (_q, b) => {
    const t = G.ensureTeam(state, Number(b.team));
    t.minority.ok = !!b.ok;
    save();
    return hostView();
  },

  'POST /api/host/kick': (_q, b) => {
    const p = state.players[b.pid];
    if (p) {
      delete state.players[p.id];
      for (const t of Object.values(state.teams)) { delete t.spoke[p.id]; if (t.minority.pid === p.id) t.minority = { pid: null, note: '', ok: true }; }
      ensureLeader(p.team);
      save();
    }
    return hostView();
  },

  'POST /api/host/reset': (_q, b) => {
    const keepPlayers = !!b.keepPlayers;
    const old = state;
    state = G.newState();
    state.teamCount = old.teamCount;
    if (keepPlayers) {
      for (const p of Object.values(old.players)) state.players[p.id] = { ...p, ranking: null, submittedAt: null };
      for (let no = 1; no <= state.teamCount; no += 1) ensureLeader(no);
    }
    save();
    return hostView();
  },
};

function setPhase(phase) {
  if (phase === state.phase) return;
  state.phase = phase;
  state.revealStep = 0;
  state.phaseEndsAt = TIMERS[phase] ? Date.now() + TIMERS[phase] * 1000 : null;
  if (phase === 'reveal') for (const t of Object.values(state.teams)) t.locked = true;
  save();
}

// ------------------------------------------------------------------ HTTP
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 100 * 1024) { reject(new HttpError(413, '요청이 너무 커요.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (_) { reject(bad('잘못된 요청이에요.')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
const sendJson = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' });

// 진행자 PIN 무차별 대입 방지: IP당 1분에 10번 실패하면 잠시 차단
const fails = new Map();
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}
function pinBlocked(req) {
  const f = fails.get(clientIp(req));
  return !!f && f.count >= 10 && Date.now() - f.first < 60000;
}
function pinFail(req) {
  const ip = clientIp(req);
  const f = fails.get(ip);
  if (!f || Date.now() - f.first >= 60000) fails.set(ip, { count: 1, first: Date.now() });
  else f.count += 1;
}

function pinOk(req) {
  const given = Buffer.from(String(req.headers['x-host-pin'] || ''));
  const want = Buffer.from(HOST_PIN);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}

function serveStatic(req, res, pathname) {
  const map = { '/': '/index.html', '/host': '/host.html' };
  const rel = map[pathname] || pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    send(res, 200, data, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/healthz') return sendJson(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) {
      const key = `${req.method} ${url.pathname}`;
      const handler = routes[key];
      if (!handler) throw new HttpError(404, '없는 API예요.');
      if (url.pathname.startsWith('/api/host/')) {
        if (pinBlocked(req)) throw new HttpError(429, '잠시 후 다시 시도해 주세요.');
        if (!pinOk(req)) { pinFail(req); throw new HttpError(401, '진행자 PIN이 맞지 않아요.'); }
      }
      const body = req.method === 'POST' ? await readBody(req) : {};
      return sendJson(res, 200, handler(url.searchParams, body));
    }
    if (req.method !== 'GET') throw new HttpError(405, 'Method Not Allowed');
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e);
    return sendJson(res, e.status || 500, { error: e instanceof HttpError ? e.message : '서버 오류가 발생했어요.' });
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🏜️  사막에서 살아남기 서버 시작  (포트 ${PORT})`);
    console.log(`   진행자 화면 : http://localhost:${PORT}/host`);
    console.log(PIN_GENERATED ? `   진행자 PIN  : ${HOST_PIN}  (HOST_PIN 환경변수를 설정하지 않아 임의로 생성됨)` : ON_RAILWAY ? '   진행자 PIN  : HOST_PIN 환경변수 값' : `   진행자 PIN  : ${HOST_PIN}`);
    console.log(`   참가자 접속 : http://localhost:${PORT}/`);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const n of list || []) if (n.family === 'IPv4' && !n.internal) console.log(`   같은 와이파이 : http://${n.address}:${PORT}/`);
    }
    console.log('');
  });
}

module.exports = { server, setPhase };
