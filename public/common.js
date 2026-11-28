'use strict';
// 참가자 앱 / 진행자 화면 공용 코드
const D = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function api(method, url, body, pin) {
    const res = await fetch(url, {
      method,
      headers: Object.assign({ 'Content-Type': 'application/json' }, pin ? { 'x-host-pin': pin } : {}),
      body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
      cache: 'no-store',
    });
    let data = {};
    try { data = await res.json(); } catch (_) { /* ignore */ }
    if (!res.ok) { const e = new Error(data.error || '요청에 실패했어요.'); e.status = res.status; throw e; }
    return data;
  }

  const fmt = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  // 서버 시계와 기기 시계 차이 보정
  let skew = 0;
  const syncClock = (serverNow) => { skew = serverNow - Date.now(); };
  const remaining = (endsAt) => (endsAt ? endsAt - (Date.now() + skew) : null);

  const PHASE_LABEL = {
    lobby: '입장', story: '비상착륙', solo: '1단계 · 개인 순위', team: '2단계 · 팀 합의',
    reveal: '3단계 · 정답 확인', debrief: '돌아보기',
  };

  // ------------------------------------------------------------ 스토리 (원문)
  // 상황·물품·정답 근거·행동 수칙은 강의 PPT "사막에서의 조난"을 따릅니다.
  const STORY = {
    openingTitle: '사막에서의 조난',
    missionLine: '탁월한 우리의 역량을 기억하며… 당신의 생존율을 높여라!',
    opening: [
      '중구도시관리공단 직원들이 탄 비행기는 미 남서부의 사막 위를 비행하던 중 사막에 불시착하고 말았습니다. 때는 8월 중순 오전 10시경이었습니다.',
      '추락 시 충격으로 조종사는 사망했습니다. 다행히 당신을 포함한 모든 팀원은 아직 아무런 상처도 입지 않았습니다. 비행하는 동안, 조종사는 당신들 어느 누구에게도 현재의 위치를 알려 줄 수 없었습니다.',
    ],
    situationTitle: '조종사가 마지막으로 알려 준 것',
    situation: [
      '불시착하기 직전, 현재 위치에서 <b>남쪽으로 70마일(약 112km)</b> 떨어진 곳에 광산촌이 있다는 것과, 비행기의 위치가 예정 항로에서 <b>65마일(약 104km) 벗어나</b> 있다는 것을 알려 주었습니다.',
      '불시착한 위치에서 광산촌 이외에는 더 가까운 인가가 없습니다.',
      '이 경비행기는 조종사가 육안으로 시계를 보며 비행하는 기종입니다. 정해진 시간에 목적지에 도착하지 못하면 <b>몇 시간 이내에 구조와 수색이 시작</b>될 것입니다.',
    ],
    weatherTitle: '지금 우리가 있는 곳',
    weather: [
      '불시착한 곳은 매우 평평하며, 선인장이 드문드문 있는 것 외에는 거칠고 메말라 보입니다.',
      '마지막으로 들은 기상 보고: 기온 약 <b>43도</b>, 지표온도 <b>53도</b>.',
      '우리 차림: 가죽 단화, 반팔 셔츠, 반바지. 모두 손수건을 가지고 있고, 주머니에는 잔돈과 볼펜, 담배 한 갑이 들어 있습니다.',
    ],
    fire: '쌍발 엔진의 경비행기가 화염에 휩싸이기 시작했습니다! 비행기 안에는 모두 15가지의 물품이 남아 있습니다. 비행기가 불타 버리기 전에, 생존에 영향을 줄 수 있는 이 물건들을 가지고 탈출해야만 합니다.',
    task: '생존을 위해 중요한 순서에 따라 물품을 1위~15위까지 우선순위를 정해 주세요.',
    steps: [
      { ic: '📖', t: '<b>상황 지시문</b>을 읽습니다.' },
      { ic: '📝', t: '<b>과제 지시문</b>을 읽습니다.' },
      { ic: '🔢', t: '<b>15가지 물품</b>의 우선순위를 정합니다.' },
    ],
    timeInfo: '개인 연구 5분 · 팀 연구 20분 · 팀장 1명 선출',
    soloRules: [
      { ic: '🤫', t: '팀원 모두가 개인 순위를 정하기 전까지는 상황이나 순위에 대해 <b>말해서는 안 됩니다.</b>' },
      { ic: '💭', t: '개인적 의사결정의 <b>이유를 설명할 수 있어야</b> 합니다. "왜 이걸 1위로 했지?"' },
    ],
    act1Title: '1막 · 반장님이 아는 길',
    act1: [
      { who: '🧔 "해봐서 아는" 반장님', say: '"여기 있다간 다 죽어요. 사막은 내가 좀 알아. 걸어서 마을을 찾아야 합니다."' },
    ],
    act1After: '모두 고개를 끄덕입니다. 걷는다는 게 가장 직관적이니까요. 신입은 입술을 달싹이지만 아무 말도 하지 않습니다. → 사실은 이게 첫 번째 함정입니다.',
    act1Ask: '여러분 팀에서는 이럴 때 누가 먼저 입을 열까요?',
    act2Title: '2막 · 신입의 한마디',
    act2: [
      { who: '👀 "눈 밝은" 신입', say: '"저… 근데 비행기가 훨씬 눈에 잘 띄지 않을까요? 사람은 점처럼 작잖아요."' },
    ],
    act2After: '반장님의 대답이 팀의 운명을 가릅니다. 끊으면 → 걷기 선택 → 생존율 하락. 경청하면 → 머무르기 선택 → 구조 확률 상승.',
    teamTask: '팀별 토의를 거쳐 팀 순위를 결정하십시오! 팀 순위의 결과는 반드시 팀 구성원 간의 <b>완전한 합의</b>에 따라 이루어진 것이어야 합니다.',
    rules: [
      { ic: '🚫', t: '<b>다수결로 하거나 너무 쉽게 타협하지 마세요!</b> 오직 이야기로 정합니다.' },
      { ic: '⏱️', t: '강사가 스톱워치로 시간을 알립니다. <b>시간이 지나면 합의를 이루지 못하더라도 토론을 끝냅니다.</b>' },
      { ic: '🗣️', t: '내 의견을 끝까지 말해 보세요. "저는 이래서 중요한 것 같아요!" 그리고 상대 말이 맞다면 기분 좋게 양보하세요.' },
    ],
    teamFlow: [
      '팀장이 팀 순위를 입력하는 동안, 모든 팀원의 폰에 <b>"내 순위와 같은지"</b>가 실시간으로 표시됩니다.',
      '내 의견이 많이 빠져 있다면 말로 설득하세요. 팀장은 팀원별 <b>의견 반영도</b>를 보며 소외된 사람이 없는지 확인합니다.',
    ],
    hint: {
      title: '정답 공개 전 전제',
      lines: [
        '광산촌으로 이동하는 것은 불가능하므로 <b>구조를 기다려야</b> 합니다.',
        '첫째, <b>구조대원에게 신호</b>할 수 있는 물건이 가장 중요하고,',
        '둘째, 구조되기 전까지 살아 있기 위해 <b>탈수를 막고 몸을 보온</b>할 수 있는 물건이 필요합니다.',
      ],
    },
    ending: [
      '구조 헬기가 사막 위를 선회합니다. 기체 옆에서 반짝이는 신호를 발견하고 내려옵니다.',
    ],
    endingDialog: [
      { who: '🧔 반장님', say: '"내가 걷자고 했을 때 신입이 말 안 했으면… 큰일 날 뻔했네."' },
      { who: '👀 신입', say: '"반장님이 방향 감각이 좋으셔서 낮에 기체 위치를 잡아 주신 덕분이에요."' },
    ],
    endingMessage: '길을 아는 사람의 경험과, 지금을 보는 사람의 관찰이 만날 때 우리는 살아서 돌아갑니다.',
    secret: '집단 지성의 비밀: 함께 이야기해서 정한 답이 혼자 정한 답보다 높아졌나요?',
    debrief: [
      '우리 팀에서 "걷자"고 처음 제안한 사람은 누구였고, 다른 의견은 얼마나 나왔나요?',
      '마음속에 정답이 있었지만 말하지 못한 순간이 있었나요?',
      '내 의견 반영도는 몇 %였나요? 그 숫자는 내 말하기와 어떤 관계가 있었나요?',
      '평소 업무에서 "일단 걷자(바로 실행하자)"와 "머무르자(생각해 보자)" 중 어느 쪽이 더 많았나요?',
    ],
    helpfulTitle: '긍정적인 구성원의 행동',
    helpful: [
      { k: '참여의 유도', t: '다정하고 친근하게 행동하며 다른 사람의 의견을 수렴' },
    ],
    helpfulTips: [
      '신념과 확신이 있는 일은 끝까지 설득하라.',
      '이래도 저래도 결과가 비슷한 것은 양보하라. (사소한 것에 목숨 걸지 마라!)',
      '확신이 없다면 경청하라.',
      '그리고 조화와 중재를 하라.',
    ],
    harmfulTitle: '부정적인 구성원의 행동',
    harmful: [
      { k: '방관', t: '침묵하거나 공상하며 참여에 소극적임' },
      { k: '지배', t: '다른 사람을 억지로 설득하거나 적개심을 보임' },
      { k: '농담', t: '적절하지 않은 유머나 농담을 남발' },
    ],
    shareTitle: '적용의 공유',
    shareFields: [
      { key: 'idea', label: '오늘 내게 중요한 아이디어' },
      { key: 'apply', label: '적용할 사항' },
      { key: 'expect', label: '기대하는 결과' },
    ],
    quote: '지도자가 없다고 탓하지 말고 네가 지도자가 되어라!',
    quoteBy: '도산 안창호',
    closing: '혼자 가면 빠르지만, 함께 가면 사막에서도 생존',
  };

  // ------------------------------------------------------------ 순위 위젯
  const itemById = (items) => Object.fromEntries(items.map((i) => [i.id, i]));
  const lt = (i) => `<span class="lt">${esc(i.letter)}</span>`;
  const dsc = (i) => (i.desc ? `<small class="ds">${esc(i.desc)}</small>` : '');

  // 순위표(읽기 전용/편집 공용) HTML. markers(id, index) → 이름 옆에 붙일 HTML
  function rankListHtml(list, items, { editable = false, total = 15, markers = null } = {}) {
    const by = itemById(items);
    let h = '<ol class="ranklist">';
    for (let i = 0; i < total; i += 1) {
      const id = list[i];
      if (!id) { h += `<li class="rankrow empty"><span class="no">${i + 1}</span><span class="nm">비어 있음</span></li>`; continue; }
      const it = by[id];
      const mk = markers ? markers(id, i) : '';
      h += `<li class="rankrow ${i < 5 ? 'top' : ''}"><span class="no">${i + 1}</span><span class="nm"><span class="e">${it.emoji}</span><span class="tx">${lt(it)}${esc(it.name)}${dsc(it)}</span></span>${mk}`;
      if (editable) {
        h += `<span class="ops"><button data-op="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="위로">▲</button>`
          + `<button data-op="down" data-i="${i}" ${i === list.length - 1 ? 'disabled' : ''} aria-label="아래로">▼</button>`
          + `<button data-op="del" data-i="${i}" aria-label="빼기">✕</button></span>`;
      }
      h += '</li>';
    }
    return `${h}</ol>`;
  }

  function poolHtml(list, items) {
    const used = new Set(list);
    const left = items.filter((i) => !used.has(i.id));
    if (!left.length) return '<p class="muted center">모든 물건의 순위를 정했어요! 👍</p>';
    return `<div class="pool">${left.map((i) => `<button class="chip" data-op="add" data-id="${i.id}"><span class="e">${i.emoji}</span><span class="tx">${lt(i)}${esc(i.name)}${dsc(i)}</span></button>`).join('')}</div>`;
  }

  // 15가지 물품 목록(보기 전용, A~O)
  function itemGridHtml(items, big) {
    return `<div class="pool">${items.map((i) => `<span class="chip" ${big ? 'style="font-size:1.1rem"' : ''}><span class="e">${i.emoji}</span><span class="tx">${lt(i)}${esc(i.name)}${dsc(i)}</span></span>`).join('')}</div>`;
  }

  // el 안에 편집기를 그린다. getList/setList 로 외부 상태와 연결
  function mountRankEditor(el, items, getList, setList, onChange) {
    const draw = () => {
      const list = getList();
      el.innerHTML = `
        <div class="bestline">★ 1~5위가 "베스트 5" 자리예요 (${list.length}/15 정함)</div>
        ${rankListHtml(list, items, { editable: true })}
        <h3 style="margin-top:14px">아직 순위가 없는 물건 <span class="muted" style="font-weight:400;font-size:.85rem">· 눌러서 다음 순위에 넣기</span></h3>
        ${poolHtml(list, items)}
        ${list.length ? '<p class="center" style="margin-top:12px"><button class="btn ghost small" data-op="clear">처음부터 다시</button></p>' : ''}`;
    };
    el.onclick = (ev) => {
      const b = ev.target.closest('button[data-op]');
      if (!b) return;
      const list = getList().slice();
      const i = Number(b.dataset.i);
      switch (b.dataset.op) {
        case 'add': list.push(b.dataset.id); break;
        case 'del': list.splice(i, 1); break;
        case 'up': if (i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]]; break;
        case 'down': if (i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]]; break;
        case 'clear': list.length = 0; break;
        default: return;
      }
      setList(list);
      draw();
      if (onChange) onChange(list);
    };
    draw();
    return { redraw: draw };
  }

  const medal = (p) => (p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : p);

  // 순위표 HTML (참가자/진행자 공용)
  function leaderboardHtml(teams, myTeam) {
    return `<table class="board"><thead><tr><th>순위</th><th class="l">팀</th><th>정확도<br>/40</th><th>시너지<br>/30</th><th>의견<br>반영<br>/30</th><th>총점</th></tr></thead><tbody>${
      teams.map((t) => `<tr class="${t.no === myTeam ? 'me' : ''}"><td class="medal">${medal(t.place)}</td><td class="l"><b>${esc(t.name)}팀</b><br><span class="muted" style="font-size:.78rem">${t.no}조 · ${t.memberCount}명</span></td><td>${t.A}</td><td>${t.B}</td><td>${round1(t.C1 + t.C2)}</td><td><b style="font-size:1.1rem">${t.total}</b></td></tr>`).join('')
    }</tbody></table>`;
  }
  const round1 = (x) => Math.round(x * 10) / 10;

  // 팀원별 의견 반영도 막대 (reflect: [{name,pct}] 또는 [{id,pct}] + names map)
  function reflectBarsHtml(rows, { leaderHint = false } = {}) {
    if (!rows.length) return '<p class="muted">개인 순위를 낸 팀원이 없어요.</p>';
    return rows.map((r) => {
      const low = r.pct < 30;
      return `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-weight:700"><span>${esc(r.name)}${r.me ? ' (나)' : ''}</span><span>${r.pct}%</span></div>
        <div class="bar"><i style="width:${Math.max(3, r.pct)}%;background:${low ? 'var(--bad)' : 'var(--ok)'}"></i></div>
        ${leaderHint && low ? `<div class="muted" style="font-size:.82rem">🙋 ${esc(r.name)}님 의견을 한 번 더 물어봐요!</div>` : ''}</div>`;
    }).join('');
  }

  // 집단 지성 그래프: 개인 평균 오차 vs 팀 오차 (낮을수록 좋음)
  function wisdomHtml(teams) {
    const withIndiv = teams.filter((t) => t.indivAvg != null);
    if (!withIndiv.length) return '<p class="muted">개인 순위를 제출한 팀이 없어요.</p>';
    const max = Math.max(60, ...withIndiv.map((t) => Math.max(t.indivAvg, t.teamErr)));
    const bar = (v, color, label) => `<div class="bar"><i style="width:${Math.max(4, (v / max) * 100)}%;background:${color}"></i><span>${label} ${v}</span></div>`;
    return `<div class="legend"><span><i style="background:#c9b48a"></i>개인 평균 오차</span><span><i style="background:var(--sun)"></i>팀 합의 오차</span><span class="muted">(낮을수록 정답에 가까워요)</span></div>${
      withIndiv.map((t) => `<div style="margin:10px 0"><b>${esc(t.name)}팀</b> ${t.beatBest ? '<span class="tag ok">팀이 최고 개인보다 우수!</span>' : ''}${bar(t.indivAvg, '#c9b48a', '개인')}${bar(t.teamErr, 'var(--sun)', '팀')}</div>`).join('')
    }`;
  }

  // 점수 계산 설명서 (팀 한 곳)
  function breakdownHtml(t, items) {
    const by = itemById(items);
    // 사람별로 묶어서 한 줄로 보여 준다
    const grouped = {};
    t.moves.forEach((m) => m.names.forEach((n) => { (grouped[n] = grouped[n] || []).push(by[m.item]); }));
    const moves = Object.keys(grouped).length
      ? Object.entries(grouped).map(([n, list]) => `<li><b>${esc(n)}</b>님의 의견 덕분에 맞힌 물건 ${list.length}개: ${list.map((i) => `${i.emoji}${esc(i.name)}`).join(', ')}</li>`).join('')
      : '<li class="muted">이번엔 해당 물건이 없었어요.</li>';
    return `<table class="board" style="text-align:left">
      <tr><td class="l"><b>A. 팀 정확도</b><br><span class="muted" style="font-size:.8rem">40 − 팀 오차 ${t.teamErr} × 40/60</span></td><td><b>${t.A}</b> / 40</td></tr>
      <tr><td class="l"><b>B. 시너지</b><br><span class="muted" style="font-size:.8rem">${t.indivAvg == null ? '개인 순위 없음' : `개인 평균 오차 ${t.indivAvg} → 팀 ${t.teamErr} (개선 ${t.improve}) × 1.5, 최대 20${t.beatBest ? ' + 최고 개인보다 우수 10' : ''}`}</span></td><td><b>${t.B}</b> / 30</td></tr>
      <tr><td class="l"><b>C1. 모두의 의견 반영</b><br><span class="muted" style="font-size:.8rem">반영도 30% 이상인 팀원 ${t.okCount}/${t.submittedCount}명 × 15</span></td><td><b>${t.C1}</b> / 15</td></tr>
      <tr><td class="l"><b>C2. 결정적 한 수</b><br><span class="muted" style="font-size:.8rem">물건 ${t.moves.length}개 × 5점 (최대 3개)</span></td><td><b>${t.C2}</b> / 15</td></tr></table>
      <ul style="margin:8px 0;padding-left:20px">${moves}</ul>`;
  }

  return {
    esc, api, fmt, syncClock, remaining, PHASE_LABEL, STORY, rankListHtml, poolHtml, itemGridHtml, mountRankEditor,
    leaderboardHtml, wisdomHtml, reflectBarsHtml, breakdownHtml, medal, itemById, lt,
  };
})();
