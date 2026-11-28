'use strict';
// 사막에서 살아남기 - 게임 데이터와 점수 계산 (서버/테스트 공용)

// 정답 순위와 근거는 강의 PPT("사막에서의 조난") 기준입니다.
// letter 는 PPT의 물품 기호(A~O)이며 참가자에게는 이 순서로 보여 줍니다(정답 순서 노출 방지).
const ITEMS = [
  { id: 'mirror', letter: 'O', name: '화장용 거울', emoji: '🪞', rank: 1, desc: '',
    reason: '100km까지 햇빛을 반사시켜 신호할 수 있다. 700만 개의 양초 빛과 같다.' },
  { id: 'coat', letter: 'N', name: '두꺼운 옷', emoji: '🧥', rank: 2, desc: '한 사람당 하나씩',
    reason: '탈수를 방지한다. 땀과 호흡으로 증발되는 45%의 수분을 보호한다.' },
  { id: 'water', letter: 'J', name: '물 1L', emoji: '💧', rank: 3, desc: '한 사람당 물이 가득한 1L들이 물통 하나씩',
    reason: '탈수를 보충한다.' },
  { id: 'flashlight', letter: 'A', name: '손전등', emoji: '🔦', rank: 4, desc: '건전지 4개 포함',
    reason: '야간 신호용. 뚜껑은 물을 받는 데 사용할 수 있다.' },
  { id: 'parachute', letter: 'H', name: '낙하산', emoji: '🪂', rank: 5, desc: '적색과 흰색, 한 벌',
    reason: '구조대원에게 잘 띄는 천막의 구실. 선인장 둘레에 걸쳐 만든다.' },
  { id: 'knife', letter: 'B', name: '재크 나이프', emoji: '🔪', rank: 6, desc: '',
    reason: '선인장을 자르는 데 쓴다. 선인장을 자르면 1L의 물을 얻을 수 있다.' },
  { id: 'raincoat', letter: 'D', name: '비닐 우의', emoji: '🌧️', rank: 7, desc: '합성수지로 만든 커다란 우의',
    reason: '이슬을 받아 먹을 수 있다.' },
  { id: 'pistol', letter: 'G', name: '권총', emoji: '🔫', rank: 8, desc: '총알이 장전된 45구경',
    reason: '신호용 공포탄을 쏠 수 있다.' },
  { id: 'sunglasses', letter: 'L', name: '선글라스', emoji: '🕶️', rank: 9, desc: '1인당 1개씩',
    reason: '시력을 보호해 준다.' },
  { id: 'bandage', letter: 'F', name: '붕대', emoji: '🩹', rank: 10, desc: '한 상자',
    reason: '상처·피부 보호용. 로프로도 사용 가능.' },
  { id: 'compass', letter: 'E', name: '나침반', emoji: '🧭', rank: 11, desc: '자석으로 된',
    reason: '구조대원의 방향을 포착.' },
  { id: 'map', letter: 'C', name: '항공지도', emoji: '🗺️', rank: 12, desc: '주변 지역에 대한',
    reason: '이동하는 전제하에 필요하다.' },
  { id: 'book', letter: 'K', name: '식용동물 책', emoji: '📖', rank: 13, desc: "'사막의 식용동물'이라는 책",
    reason: '무료함을 달랜다.' },
  { id: 'vodka', letter: 'M', name: '보드카', emoji: '🍾', rank: 14, desc: '2L들이 독한 보드카 한 병',
    reason: '먹으면 더 갈증이 난다. 몸에 바르면 시원하다.' },
  { id: 'salt', letter: 'I', name: '정제소금', emoji: '💊', rank: 15, desc: '1,000개가 든 병',
    reason: '물이 공급되는 전제하에 필요하다.' },
].map((i) => ({ ...i, value: 16 - i.rank })); // PPT 정답표의 "점수" 열(15~1)

const ITEM_IDS = ITEMS.map((i) => i.id);
const ANSWER = Object.fromEntries(ITEMS.map((i) => [i.id, i.rank]));
const N = ITEMS.length; // 15
const BEST5 = new Set(ITEMS.filter((i) => i.rank <= 5).map((i) => i.id));
// 참가자에게 보여 주는 순서: PPT의 A → O
const DISPLAY_ITEMS = ITEMS.slice().sort((a, b) => a.letter.localeCompare(b.letter));

// 점수 설정 (총 100점)
const SCORE = {
  accuracyMax: 40,       // A. 팀 정확도
  accuracyBase: 60,      // 팀 오차점수 60이면 0점
  synergyMax: 30,        // B. 시너지
  synergyImproveMax: 20, // 개선폭 × 1.5, 최대 20
  synergyImproveRate: 1.5,
  synergyBonus: 10,      // 팀이 팀 내 최고 개인보다 좋으면 +10
  reflectMax: 15,        // C1. 모두의 의견이 담겼는가
  reflectBase: 75,       // 무작위 순위끼리의 평균 거리(≈74.7) → 반영도 0%
  reflectOk: 0.3,        // 반영도 30% 이상이면 "의견이 담김"
  decisiveMax: 15,       // C2. 결정적 한 수
  decisivePer: 5,        // 물건 1개당 5점, 최대 3개
  decisiveCap: 3,
  hitTolerance: 1,       // 정답과 ±1 이내면 "맞힘"
  offBy: 3,              // 정답과 3 이상 차이나면 "빗나감"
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

// 일부만 정해진 순위는 남은 물건을 기본(정답 순서가 아닌 A~O) 순서로 뒤에 붙여 15개로 만든다.
function normalize(r) {
  const out = [];
  const seen = new Set();
  if (Array.isArray(r)) {
    for (const id of r) {
      if (ANSWER[id] && !seen.has(id)) { out.push(id); seen.add(id); }
    }
  }
  for (const it of DISPLAY_ITEMS) if (!seen.has(it.id)) out.push(it.id);
  return out;
}

const positions = (full) => Object.fromEntries(full.map((id, i) => [id, i + 1]));

// 오차점수: 물건마다 |내 순위 - 정답 순위| 의 합 (0이 만점, 최악 112)
function errorScore(full) {
  let sum = 0;
  full.forEach((id, idx) => { sum += Math.abs(idx + 1 - ANSWER[id]); });
  return sum;
}

// 두 순위표 사이의 거리: 물건마다 |순위 차이| 의 합
function rankDistance(a, b) {
  const pb = positions(b);
  let sum = 0;
  a.forEach((id, idx) => { sum += Math.abs(idx + 1 - pb[id]); });
  return sum;
}

// 내 의견 반영도 (0~1): 내 순위와 팀 순위가 같을수록 1, 무작위 수준이면 0
function reflectRate(mine, team) {
  return Math.max(0, 1 - rankDistance(normalize(mine), normalize(team)) / SCORE.reflectBase);
}

// 내가 적은 1~5위 중 정답 베스트5(거울·옷·물·전등·낙하산)의 개수
function best5Hits(full) {
  return full.slice(0, 5).filter((id) => BEST5.has(id)).length;
}

/**
 * 결정적 한 수: 팀원 대부분이 빗나갔던 물건을 한 사람이 정확히 짚었고, 팀이 그 의견을 따라 맞힌 경우
 *  - 그 팀원의 순위가 정답과 ±1 이내
 *  - 팀 최종 순위도 정답과 ±1 이내
 *  - 다른 팀원의 절반 이상이 정답과 3 이상 차이
 * @param teamFull 팀 최종 순위(15개)
 * @param members [{id, ranking(15개)}]
 */
function decisiveMoves(teamFull, members) {
  if (members.length < 2) return [];
  const t = positions(teamFull);
  const pm = members.map((m) => ({ id: m.id, pos: positions(normalize(m.ranking)) }));
  const out = [];
  for (const it of ITEMS) {
    if (Math.abs(t[it.id] - it.rank) > SCORE.hitTolerance) continue;
    const credited = [];
    for (const m of pm) {
      if (Math.abs(m.pos[it.id] - it.rank) > SCORE.hitTolerance) continue;
      const others = pm.filter((o) => o.id !== m.id);
      const off = others.filter((o) => Math.abs(o.pos[it.id] - it.rank) >= SCORE.offBy).length;
      if (off * 2 >= others.length) credited.push(m.id);
    }
    if (credited.length) out.push({ item: it.id, members: credited });
  }
  return out;
}

const round1 = (x) => Math.round(x * 10) / 10;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * 팀 점수 계산
 * @param {object} p
 *   teamRanking: 팀 합의 순위(부분 가능)
 *   members: 개인 순위를 제출한 팀원 [{id, ranking}] (완성본)
 */
function scoreTeam({ teamRanking, members }) {
  const full = normalize(teamRanking);
  const teamErr = errorScore(full);
  const indivErrs = members.map((m) => errorScore(normalize(m.ranking)));
  const hasIndiv = indivErrs.length > 0;
  const indivAvg = hasIndiv ? indivErrs.reduce((a, b) => a + b, 0) / indivErrs.length : null;
  const indivBest = hasIndiv ? Math.min(...indivErrs) : null;

  // A. 팀 정확도
  const A = clamp(SCORE.accuracyMax - teamErr * (SCORE.accuracyMax / SCORE.accuracyBase), 0, SCORE.accuracyMax);

  // B. 시너지
  let improve = 0;
  let beatBest = false;
  let B = 0;
  if (hasIndiv) {
    improve = indivAvg - teamErr;
    const bPart = clamp(improve * SCORE.synergyImproveRate, 0, SCORE.synergyImproveMax);
    beatBest = teamErr < indivBest;
    B = clamp(bPart + (beatBest ? SCORE.synergyBonus : 0), 0, SCORE.synergyMax);
  }

  // C1. 모두의 의견이 팀 순위에 담겼는가 (반영도 30% 이상인 팀원의 비율)
  const reflect = members.map((m) => ({ id: m.id, rate: reflectRate(m.ranking, full) }));
  const okCount = reflect.filter((r) => r.rate >= SCORE.reflectOk).length;
  const C1 = hasIndiv ? SCORE.reflectMax * (okCount / members.length) : 0;

  // C2. 결정적 한 수
  const moves = decisiveMoves(full, members);
  const C2 = clamp(moves.length, 0, SCORE.decisiveCap) * SCORE.decisivePer;

  return {
    teamErr,
    indivAvg: hasIndiv ? round1(indivAvg) : null,
    indivBest,
    improve: hasIndiv ? round1(improve) : null,
    beatBest,
    best5: best5Hits(full),
    reflect, okCount, moves,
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
    players: {},       // pid -> {id,name,team,joinedAt,ranking,submittedAt,share}
    teams: {},         // teamNo -> {leader, ranking, locked}
  };
}

function ensureTeam(state, no) {
  if (!state.teams[no]) state.teams[no] = { leader: null, ranking: [], locked: false };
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

// 팀 순위가 완성됐을 때, 팀원별 의견 반영도(%)
function liveReflect(state, no) {
  const t = state.teams[no];
  if (!t || !isValidRanking(t.ranking)) return null;
  const out = {};
  for (const m of teamMembers(state, no)) {
    if (isValidRanking(m.ranking)) out[m.id] = Math.round(reflectRate(m.ranking, t.ranking) * 100);
  }
  return out;
}

function computeResults(state) {
  const teams = [];
  for (const [noStr, t] of Object.entries(state.teams)) {
    const no = Number(noStr);
    const all = teamMembers(state, no);
    if (!all.length) continue;
    const solo = all.filter((m) => isValidRanking(m.ranking)).map((m) => ({ id: m.id, ranking: m.ranking }));
    const s = scoreTeam({ teamRanking: t.ranking, members: solo });
    const nameOf = (id) => (state.players[id] || {}).name || '';
    teams.push({
      no, name: TEAM_NAMES[(no - 1) % TEAM_NAMES.length],
      memberCount: all.length,
      submittedCount: solo.length,
      complete: isValidRanking(t.ranking),
      ranking: normalize(t.ranking),
      ...s,
      reflect: s.reflect.map((r) => ({ id: r.id, name: nameOf(r.id), pct: Math.round(r.rate * 100) })),
      moves: s.moves.map((m) => ({ item: m.item, names: m.members.map(nameOf) })),
    });
  }
  teams.sort((a, b) => b.total - a.total || a.teamErr - b.teamErr || a.no - b.no);
  teams.forEach((t, i) => { t.place = i + 1; });

  const players = {};
  for (const p of Object.values(state.players)) {
    if (!isValidRanking(p.ranking)) continue;
    const t = state.teams[p.team];
    players[p.id] = {
      err: errorScore(p.ranking),
      best5: best5Hits(p.ranking),
      reflect: t && isValidRanking(t.ranking) ? Math.round(reflectRate(p.ranking, t.ranking) * 100) : null,
    };
  }
  return { teams, players };
}

module.exports = {
  ITEMS, DISPLAY_ITEMS, ITEM_IDS, ANSWER, N, SCORE, PHASES, REVEAL_STEPS, TEAM_NAMES, ROLES,
  isValidRanking, normalize, errorScore, rankDistance, reflectRate, best5Hits, decisiveMoves, scoreTeam,
  newState, ensureTeam, teamMembers, roleIndexFor, liveReflect, computeResults,
};
