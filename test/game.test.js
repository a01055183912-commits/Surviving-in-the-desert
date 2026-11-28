'use strict';
const test = require('node:test');
const assert = require('node:assert');
const g = require('../lib/game');

const answer = g.ITEMS.slice().sort((a, b) => a.rank - b.rank).map((i) => i.id);
const reversed = answer.slice().reverse();
const swap = (arr, i, j) => { const a = arr.slice(); [a[i], a[j]] = [a[j], a[i]]; return a; };
const mem = (id, ranking) => ({ id, ranking });

test('정답 순위는 오차 0, 완전 역순은 최악 112', () => {
  assert.strictEqual(g.errorScore(answer), 0);
  assert.strictEqual(g.errorScore(reversed), 112);
});

test('PPT 정답표: 거울1, 옷2, 물3, 손전등4, 낙하산5 … 정제소금15', () => {
  assert.deepStrictEqual(answer.slice(0, 5), ['mirror', 'coat', 'water', 'flashlight', 'parachute']);
  assert.strictEqual(answer[14], 'salt');
  assert.strictEqual(g.ITEMS.find((i) => i.id === 'mirror').value, 15);
  assert.strictEqual(g.ITEMS.find((i) => i.id === 'salt').value, 1);
});

test('참가자에게 보이는 순서(A~O)는 정답 순서와 다르다', () => {
  assert.deepStrictEqual(g.DISPLAY_ITEMS.map((i) => i.letter).join(''), 'ABCDEFGHIJKLMNO');
  assert.notDeepStrictEqual(g.DISPLAY_ITEMS.map((i) => i.id), answer);
  assert.ok(g.errorScore(g.DISPLAY_ITEMS.map((i) => i.id)) > 40);
});

test('베스트5 개수', () => {
  assert.strictEqual(g.best5Hits(answer), 5);
  assert.strictEqual(g.best5Hits(reversed), 0);
});

test('순위 검증/보정', () => {
  assert.ok(g.isValidRanking(answer));
  assert.ok(!g.isValidRanking(answer.slice(1)));
  assert.ok(!g.isValidRanking([...answer.slice(1), 'water']));
  const n = g.normalize(['salt', 'salt', 'nope']);
  assert.strictEqual(n.length, 15);
  assert.strictEqual(n[0], 'salt');
});

test('반영도: 같으면 100%, 역순이면 0%, 거리 75 이상은 0%', () => {
  assert.strictEqual(g.reflectRate(answer, answer), 1);
  assert.strictEqual(g.reflectRate(answer, reversed), 0);
  const d = g.rankDistance(swap(answer, 0, 1), answer);
  assert.strictEqual(d, 2);
  assert.ok(Math.abs(g.reflectRate(swap(answer, 0, 1), answer) - (1 - 2 / 75)) < 1e-9);
});

test('시나리오: 개인 평균 112 → 팀 30 이면 A=20, B=30(상한)', () => {
  let team = answer;
  team = swap(team, 0, 5); team = swap(team, 1, 6); team = swap(team, 2, 7); // 오차 10+10+10
  assert.strictEqual(g.errorScore(team), 30);
  const r = g.scoreTeam({ teamRanking: team, members: [mem('a', reversed), mem('b', reversed), mem('c', reversed)] });
  assert.strictEqual(r.A, 20);
  assert.strictEqual(r.B, 30);
  assert.ok(r.beatBest);
});

test('팀이 개인보다 못하면 시너지 0', () => {
  const r = g.scoreTeam({ teamRanking: reversed, members: [mem('a', answer)] });
  assert.strictEqual(r.A, 0);
  assert.strictEqual(r.B, 0);
});

test('C1: 팀 순위가 한 명의 의견을 완전히 무시하면 비율만큼 감점', () => {
  // a,b 는 정답, c 는 역순. 팀 = 정답 → c 의 반영도 0%
  const r = g.scoreTeam({ teamRanking: answer, members: [mem('a', answer), mem('b', answer), mem('c', reversed)] });
  assert.strictEqual(r.okCount, 2);
  assert.strictEqual(r.C1, 10);
  const all = g.scoreTeam({ teamRanking: answer, members: [mem('a', answer), mem('b', answer)] });
  assert.strictEqual(all.C1, 15);
});

test('C2 결정적 한 수: 다수가 빗나간 물건을 한 명이 맞히고 팀이 따르면 5점', () => {
  // 모두 역순(전부 빗나감) 인데 c 만 정답. 팀=정답 → 거울 등 많은 물건에서 c 가 결정적
  const r = g.scoreTeam({ teamRanking: answer, members: [mem('a', reversed), mem('b', reversed), mem('c', answer)] });
  assert.ok(r.moves.length >= 3);
  assert.deepStrictEqual(r.moves[0].members, ['c']);
  assert.strictEqual(r.C2, 15); // 최대 3개 × 5점
});

test('C2: 팀이 틀렸으면 결정적 한 수가 아님 / 혼자뿐인 팀은 0', () => {
  const wrong = g.scoreTeam({ teamRanking: reversed, members: [mem('a', reversed), mem('b', reversed), mem('c', answer)] });
  assert.strictEqual(wrong.C2, 0);
  const solo = g.scoreTeam({ teamRanking: answer, members: [mem('a', answer)] });
  assert.strictEqual(solo.C2, 0);
});

test('C2: 모두가 이미 맞혔다면(다수가 빗나가지 않음) 결정적 한 수가 아님', () => {
  const r = g.scoreTeam({ teamRanking: answer, members: [mem('a', answer), mem('b', answer), mem('c', answer)] });
  assert.strictEqual(r.C2, 0);
});

test('개인 제출이 없으면 B·C 모두 0 (오류 없이)', () => {
  const r = g.scoreTeam({ teamRanking: answer, members: [] });
  assert.strictEqual(r.B, 0);
  assert.strictEqual(r.C1, 0);
  assert.strictEqual(r.C2, 0);
  assert.strictEqual(r.A, 40);
});

test('총점은 최대 100점', () => {
  const r = g.scoreTeam({ teamRanking: answer, members: [mem('a', reversed), mem('b', reversed), mem('c', answer)] });
  assert.ok(r.total <= 100);
  assert.strictEqual(r.A + r.B + r.C1 + r.C2, r.total);
});

test('순위표 정렬, 실시간 반영도, 개인 결과', () => {
  const s = g.newState();
  const add = (id, team, ranking) => { s.players[id] = { id, name: id, team, joinedAt: Number(id.slice(1)), ranking }; };
  add('p1', 1, reversed); add('p2', 1, answer);
  add('p3', 2, reversed); add('p4', 2, reversed);
  g.ensureTeam(s, 1).ranking = answer;
  g.ensureTeam(s, 2).ranking = reversed;
  const res = g.computeResults(s);
  assert.strictEqual(res.teams[0].no, 1);
  assert.strictEqual(res.teams[0].place, 1);
  assert.strictEqual(res.teams[1].place, 2);
  assert.deepStrictEqual(g.liveReflect(s, 1), { p1: 0, p2: 100 });
  assert.strictEqual(res.players.p2.reflect, 100);
  assert.strictEqual(res.players.p1.err, 112);
  assert.strictEqual(res.teams[0].moves[0].names[0], 'p2');
});
