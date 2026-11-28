'use strict';
// 사막에서 살아남기 - 게임 데이터와 점수 계산 (서버/테스트 공용)

// 정답 순위는 강의 PPT(3차시 사막 생존 게임) 기준입니다.
const ITEMS = [
  { id: 'mirror', name: '화장용 손거울', emoji: '🪞', rank: 1,
    reason: '햇빛을 반사해 100km 밖까지 신호를 보낼 수 있어요. 양초 700만 개 밝기!' },
  { id: 'coat', name: '두꺼운 옷', emoji: '🧥', rank: 2,
    reason: '더운데 두꺼운 옷? 땀 증발을 막아 몸속 수분을 지켜 줍니다.' },
  { id: 'water', name: '물 1L', emoji: '💧', rank: 3,
    reason: '목마름을 달래 줍니다. 아껴 마셔야 해요.' },
  { id: 'flashlight', name: '손전등', emoji: '🔦', rank: 4,
    reason: '밤에 신호를 보내요. 뚜껑은 물그릇으로도 쓸 수 있습니다.' },
  { id: 'parachute', name: '낙하산', emoji: '🪂', rank: 5,
    reason: '빨강·하양 천막을 치면 그늘이 되고, 하늘에서 잘 보입니다.' },
  { id: 'knife', name: '잭나이프', emoji: '🔪', rank: 6,
    reason: '선인장을 잘라 수분을 섭취할 수 있어요.' },
  { id: 'raincoat', name: '비닐 우비', emoji: '🌧️', rank: 7,
    reason: '새벽 이슬을 받아 마실 수 있습니다.' },
  { id: 'pistol', name: '권총', emoji: '🔫', rank: 8,
    reason: '쏘는 것이 아니라 "탕!" 소리로 구조 신호를 보냅니다.' },
  { id: 'sunglasses', name: '선글라스', emoji: '🕶️', rank: 9,
    reason: '걸어서 이동할 때 필요한 물건. 우리는 기다려야 합니다.' },
  { id: 'bandage', name: '붕대', emoji: '🩹', rank: 10,
    reason: '다친 사람이 없으니 급하지 않아요.' },
  { id: 'compass', name: '나침반', emoji: '🧭', rank: 11,
    reason: '이동할 때나 필요합니다. 기다리는 전략에선 쓸모가 낮아요.' },
  { id: 'map', name: '항공지도', emoji: '🗺️', rank: 12,
    reason: '현재 위치를 모르면 의미가 없고, 걷게 만드는 유혹이 됩니다.' },
  { id: 'book', name: '식용동물 책', emoji: '📖', rank: 13,
    reason: '읽을거리일 뿐, 사냥할 힘도 물도 없습니다.' },
  { id: 'vodka', name: '보드카', emoji: '🍾', rank: 14,
    reason: '술은 탈수를 가속합니다. 마시면 치명적!' },
  { id: 'salt', name: '소금 알약', emoji: '💊', rank: 15,
    reason: '물 없이 먹으면 오히려 탈수가 심해집니다. 치명적!' },
];

const ITEM_IDS = ITEMS.map((i) => i.id);
const ANSWER = Object.fromEntries(ITEMS.map((i) => [i.id, i.rank]));
const N = ITEMS.length; // 15
const BEST5 = new Set(ITEMS.filter((i) => i.rank <= 5).map((i) => i.id));

// 점수 설정 (총 100점)
const SCORE = {
  accuracyMax: 40,       // A. 팀 정확도
  accuracyBase: 60,      // 오차점수 60이면 0점
  synergyMax: 30,        // B. 시너지
  synergyImproveMax: 20, // 개선폭 × 1.5, 최대 20
  synergyImproveRate: 1.5,
  synergyBonus: 10,      // 팀이 팀 내 최고 개인보다 좋으면 +10
  speakMax: 15,          // C1. 전원 발언
  speakPenalty: 3,       // 한 명 빠질 때마다 -3
  minorityMax: 15,       // C2. 소수 의견 채택
};

const PHASES = ['lobby', 'story', 'solo', 'team', 'reveal', 'debrief'];
// 정답 공개 단계: 0 힌트 / 1 1~4위 / 2 5~8위 / 3 9~15위 / 4 점수 / 5 순위표
const REVEAL_STEPS = 5;

const TEAM_NAMES = ['낙타', '선인장', '오아시스', '전갈', '독수리', '도마뱀', '사막여우', '신기루', '모래바람', '방울뱀'];

const ROLES = [
  { key: 'captain', icon: '🧔', title: '"해봐서 아는" 반장님',
    line: '"사막은 내가 좀 알아. 일단 걸어가면 마을이 나와."',
    mission: '경험담을 말하되, 마지막엔 꼭 "다른 생각 있어요?"라고 한 번 물어보세요.' },
  { key: 'deputy', icon: '🙂', title: '"눈치 빠른" 대리님',
    line: '"반장님 말씀이 맞는 것 같기도 하고…"',
    mission: '"제 생각엔요"로 시작하는 내 의견을 하나 꼭 말해 보세요.' },
  { key: 'rookie', icon: '👀', title: '"눈 밝은" 신입',
    line: '"저… 비행기가 훨씬 눈에 잘 띄지 않을까요?"',
    mission: '눈에 띈 단서 한 가지를 회의 시작하자마자 먼저 말해 보세요.' },
  { key: 'quiet', icon: '📝', title: '"조용한" 주무관',
    line: '(열심히 메모 중…)',
    mission: '메모해 둔 내 순위 이유 한 가지를 큰 소리로 읽어 주세요.' },
  { key: 'mood', icon: '🤗', title: '분위기 메이커',
    line: '"다 좋은 것 같아요~"',
    mission: '"다 좋아요" 금지! 가장 마음에 드는 의견과 그 이유를 말해 보세요.' },
  { key: 'intern', icon: '🙋', title: '막내 인턴',
    line: '"근데 이거, 왜 이렇게 해요?"',
    mission: '"왜요?" 질문을 한 번 던져 보세요. 질문 하나가 판을 뒤집습니다.' },
];

function isValidRanking(r) {
  if (!Array.isArray(r) || r.length !== N) return false;
  const seen = new Set();
  for (const id of r) {
    if (typeof id !== 'string' || !ANSWER[id] || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

// 일부만 정해진 순위는 남은 물건을 기본 순서로 뒤에 붙여 15개로 만든다.
function normalize(r) {
  const out = [];
  const seen = new Set();
  if (Array.isArray(r)) {
    for (const id of r) {
      if (ANSWER[id] && !seen.has(id)) { out.push(id); seen.add(id); }
    }
  }
  for (const id of ITEM_IDS) if (!seen.has(id)) out.push(id);
  return out;
}

// 오차점수: 물건마다 |내 순위 - 정답 순위| 의 합 (0이 만점, 최악 112)
function errorScore(full) {
  let sum = 0;
  full.forEach((id, idx) => { sum += Math.abs(idx + 1 - ANSWER[id]); });
  return sum;
}

// 내가 적은 1~5위 중 정답 베스트5(거울·옷·물·전등·낙하산)의 개수
function best5Hits(full) {
  return full.slice(0, 5).filter((id) => BEST5.has(id)).length;
}

const round1 = (x) => Math.round(x * 10) / 10;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * 팀 점수 계산
 * @param {object} p
 *   teamRanking: 팀 합의 순위(부분 가능)
 *   memberRankings: 개인 순위 배열들(제출한 사람만, 완성본)
 *   memberCount: 팀원 수
 *   spokeCount: 발언 체크된 팀원 수
 *   minorityOk: 소수 의견 채택 인정 여부
 */
function scoreTeam({ teamRanking, memberRankings, memberCount, spokeCount, minorityOk }) {
  const full = normalize(teamRanking);
  const teamErr = errorScore(full);
  const indivErrs = memberRankings.map((r) => errorScore(normalize(r)));
  const hasIndiv = indivErrs.length > 0;
  const indivAvg = hasIndiv ? indivErrs.reduce((a, b) => a + b, 0) / indivErrs.length : null;
  const indivBest = hasIndiv ? Math.min(...indivErrs) : null;

  const A = clamp(SCORE.accuracyMax - teamErr * (SCORE.accuracyMax / SCORE.accuracyBase), 0, SCORE.accuracyMax);

  let improve = 0;
  let beatBest = false;
  let B = 0;
  if (hasIndiv) {
    improve = indivAvg - teamErr;
    const bPart = clamp(improve * SCORE.synergyImproveRate, 0, SCORE.synergyImproveMax);
    beatBest = teamErr < indivBest;
    B = clamp(bPart + (beatBest ? SCORE.synergyBonus : 0), 0, SCORE.synergyMax);
  }

  const missing = clamp(memberCount - spokeCount, 0, memberCount);
  const C1 = clamp(SCORE.speakMax - SCORE.speakPenalty * missing, 0, SCORE.speakMax);
  const C2 = minorityOk ? SCORE.minorityMax : 0;

  return {
    teamErr,
    indivAvg: hasIndiv ? round1(indivAvg) : null,
    indivBest,
    improve: hasIndiv ? round1(improve) : null,
    beatBest,
    best5: best5Hits(full),
    A: round1(A), B: round1(B), C1: round1(C1), C2: round1(C2),
    total: round1(A + B + C1 + C2),
  };
}

// ------------------------------------------------------------------ 상태
function newState() {
  return {
    phase: 'lobby',
    revealStep: 0,
    teamCount: 6,
    phaseEndsAt: null, // epoch ms, 타이머
    players: {},       // pid -> {id,name,team,joinedAt,ranking,submittedAt}
    teams: {},         // teamNo -> {leader, ranking, locked, spoke:{pid:true}, minority:{pid,note,ok}}
  };
}

function ensureTeam(state, no) {
  if (!state.teams[no]) {
    state.teams[no] = { leader: null, ranking: [], locked: false, spoke: {}, minority: { pid: null, note: '', ok: true } };
  }
  return state.teams[no];
}

function teamMembers(state, no) {
  return Object.values(state.players)
    .filter((p) => p.team === no)
    .sort((a, b) => a.joinedAt - b.joinedAt);
}

function roleIndexFor(state, player) {
  const idx = teamMembers(state, player.team).findIndex((m) => m.id === player.id);
  return (Math.max(idx, 0) + player.team - 1) % ROLES.length;
}

function computeResults(state) {
  const teams = [];
  for (const [noStr, t] of Object.entries(state.teams)) {
    const no = Number(noStr);
    const members = teamMembers(state, no);
    if (!members.length) continue;
    const memberRankings = members.filter((m) => isValidRanking(m.ranking)).map((m) => m.ranking);
    const spokeCount = members.filter((m) => t.spoke[m.id]).length;
    const minorityOk = !!(t.minority.pid && t.minority.note.trim() && t.minority.ok !== false);
    const s = scoreTeam({
      teamRanking: t.ranking, memberRankings, memberCount: members.length, spokeCount, minorityOk,
    });
    teams.push({
      no, name: TEAM_NAMES[(no - 1) % TEAM_NAMES.length],
      memberCount: members.length,
      submittedCount: memberRankings.length,
      spokeCount,
      complete: isValidRanking(t.ranking),
      ranking: normalize(t.ranking),
      minority: { ...t.minority, name: (state.players[t.minority.pid] || {}).name || null },
      ...s,
    });
  }
  teams.sort((a, b) => b.total - a.total || a.teamErr - b.teamErr || a.no - b.no);
  teams.forEach((t, i) => { t.place = i + 1; });

  const players = {};
  for (const p of Object.values(state.players)) {
    if (!isValidRanking(p.ranking)) continue;
    players[p.id] = { err: errorScore(p.ranking), best5: best5Hits(p.ranking) };
  }
  return { teams, players };
}

module.exports = {
  ITEMS, ITEM_IDS, ANSWER, N, SCORE, PHASES, REVEAL_STEPS, TEAM_NAMES, ROLES,
  isValidRanking, normalize, errorScore, best5Hits, scoreTeam,
  newState, ensureTeam, teamMembers, roleIndexFor, computeResults,
};
