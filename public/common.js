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
    lobby: '입장', story: '비상착륙', solo: '1단계 · 혼자 정하기', team: '2단계 · 팀이 하나로',
    reveal: '3단계 · 정답 확인', debrief: '돌아보기',
  };

  // ------------------------------------------------------------ 스토리 (원문)
  const STORY = {
    openingTitle: '비행기가 사막에 뚝!',
    opening: [
      '중구도시관리공단 직원 6명이 해외 우수사례 시찰을 위해 소형 전세기에 올랐습니다.',
      '때는 8월, 오전 10시. 비행 중 기체 이상이 생겼고, 조종사는 미국 남서부 사막 한가운데에 불시착했습니다.',
      '기온 43도, 땅바닥은 53도. 조종사는 안타깝게도 사망했지만, 다행히 우리는 다친 사람이 아무도 없습니다.',
      '통신 장비는 고장 났고 기체는 더 날 수 없습니다. 지금부터 여러분의 판단이 우리 팀의 생존율을 결정합니다.',
    ],
    factsTitle: '우리가 알고 있는 세 가지 사실',
    facts: [
      { n: 1, t: '남쪽으로 약 <b>112km</b> 거리에 광산 마을이 있습니다.', s: '걸어가기엔 너무 멉니다.' },
      { n: 2, t: '원래 가려던 경로에서 약 <b>104km</b> 벗어났습니다.', s: '아무도 우리가 어디 있는지 모릅니다.' },
      { n: 3, t: '비행기가 도착하지 않으면 몇 시간 내로 <b>구조대가 출발</b>합니다.', s: '기다리면 구조대가 옵니다.' },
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
    act3Title: '3막 · 15가지 물품, 그리고 구조',
    act3: '기체 안에 남은 물건은 단 15가지. 다 타버리기 전에, 살아남는 데 가장 중요한 순서대로 1위부터 15위까지 순위를 정해 봅시다.',
    rules: [
      { ic: '🚫', t: '<b>다수결은 반칙!</b> 오직 이야기로만 정합니다. 모두가 말할 수 있게 팀장 1명을 뽑아 주세요.' },
      { ic: '🗣️', t: '<b>내 의견을 끝까지 말해 보세요.</b> "저는 이래서 중요한 것 같아요!"' },
      { ic: '🤝', t: '<b>상대방의 말이 맞다고 생각되면 기분 좋게 양보</b>하세요.' },
    ],
    hint: {
      title: '정답 공개 전 힌트! 걸어가면 안 돼요',
      lines: [
        '43도 더위에 112km를 걷는 것은 불가능합니다!',
        '구조대는 반드시 찾아오므로 정답은 <b>기다리며 버티기</b>입니다.',
      ],
      strategies: ['핵심 전략 1: 구조대에게 신호 보내기 ("우리 여기 있어요!")', '핵심 전략 2: 물을 지키고 몸을 보호하기 (탈수 방지)'],
    },
    ending: [
      '구조 헬기가 사막 위를 선회합니다. 기체 옆에서 반짝이는 신호를 발견하고 내려옵니다.',
    ],
    endingDialog: [
      { who: '🧔 반장님', say: '"내가 걷자고 했을 때 신입이 말 안 했으면… 큰일 날 뻔했네."' },
      { who: '👀 신입', say: '"반장님이 방향 감각이 좋으셔서 낮에 기체 위치를 잡아 주신 덕분이에요."' },
    ],
    endingMessage: '길을 아는 사람의 경험과, 지금을 보는 사람의 관찰이 만날 때 우리는 살아서 돌아갑니다.',
    secret: '집단 지성의 비밀: 함께 이야기해서 정한 답이 혼자 정한 답보다 훨씬 높습니다.',
    debrief: [
      '우리 팀에서 "걷자"고 처음 제안한 사람은 누구였고, 다른 의견은 얼마나 나왔나요?',
      '마음속에 정답이 있었지만 말하지 못한 순간이 있었나요?',
      '순위를 정하는 동안 가장 의견이 부딪힌 물건은 무엇이었나요?',
      '평소 업무에서 "일단 걷자(바로 실행하자)"와 "머무르자(생각해 보자)" 중 어느 쪽이 더 많았나요?',
      '내일 회의에서 바꿀 한 가지는 무엇인가요?',
    ],
    helpful: ['"어떻게 생각하세요?" 물어봐 주기', '끝까지 듣고 고개 끄덕여 주기', '다정하게 말하고 "오~" 인정하기'],
    harmful: ['내 말만 우기고 밀어붙이기', '남의 의견에 빈정대기', '입 다물고 구경만 하기 (방관)'],
    takeaways: ['혼자 정한 답보다 좋은 팀의 답', '투표 없이 이야기로 합의한 경험', '갈등 = 더 좋은 결정의 재료'],
    closing: '혼자 가면 빠르지만, 함께 가면 사막에서도 생존',
  };

  // ------------------------------------------------------------ 순위 위젯
  const itemById = (items) => Object.fromEntries(items.map((i) => [i.id, i]));

  // 순위표(읽기 전용/편집 공용) HTML
  function rankListHtml(list, items, { editable = false, total = 15 } = {}) {
    const by = itemById(items);
    let h = '<ol class="ranklist">';
    for (let i = 0; i < total; i += 1) {
      const id = list[i];
      if (!id) { h += `<li class="rankrow empty"><span class="no">${i + 1}</span><span class="nm">비어 있음</span></li>`; continue; }
      const it = by[id];
      h += `<li class="rankrow ${i < 5 ? 'top' : ''}"><span class="no">${i + 1}</span><span class="nm"><span class="e">${it.emoji}</span>${esc(it.name)}</span>`;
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
    return `<div class="pool">${left.map((i) => `<button class="chip" data-op="add" data-id="${i.id}"><span class="e">${i.emoji}</span>${esc(i.name)}</button>`).join('')}</div>`;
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
    return `<table class="board"><thead><tr><th>순위</th><th class="l">팀</th><th>정확도<br>/40</th><th>시너지<br>/30</th><th>참여도<br>/30</th><th>총점</th></tr></thead><tbody>${
      teams.map((t) => `<tr class="${t.no === myTeam ? 'me' : ''}"><td class="medal">${medal(t.place)}</td><td class="l"><b>${esc(t.name)}팀</b><br><span class="muted" style="font-size:.78rem">${t.no}조 · ${t.memberCount}명</span></td><td>${t.A}</td><td>${t.B}</td><td>${t.C1 + t.C2}</td><td><b style="font-size:1.1rem">${t.total}</b></td></tr>`).join('')
    }</tbody></table>`;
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

  return { esc, api, fmt, syncClock, remaining, PHASE_LABEL, STORY, rankListHtml, poolHtml, mountRankEditor, leaderboardHtml, wisdomHtml, medal, itemById };
})();
