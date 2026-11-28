'use strict';
const test = require('node:test');
const assert = require('node:assert');
const g = require('../lib/game');

const answer = g.ITEMS.slice().sort((a, b) => a.rank - b.rank).map((i) => i.id);
const reversed = answer.slice().reverse();

test('정답 순위는 오차 0, 완전 역순은 최악 112', () => {
  assert.strictEqual(g.errorScore(answer), 0);
  assert.strictEqual(g.errorScore(reversed), 112);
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

test('시나리오 예시: 개인 평균 48 → 팀 30 이면 정확도 20, 시너지 27+', () => {
  // 팀 오차 30이 되도록 인접 교환으로 구성
  const swap = (arr, i, j) => { const a = arr.slice(); [a[i], a[j]] = [a[j], a[i]]; return a; };
  let team = answer;
  // (0,5) 교환 → 오차 10, (1,6) → 10, (2,7) → 10 : 합계 30
  team = swap(team, 0, 5); team = swap(team, 1, 6); team = swap(team, 2, 7);
  assert.strictEqual(g.errorScore(team), 30);
  const worse = [reversed, reversed, reversed]; // 개인 112 (평균 112)
  const r = g.scoreTeam({ teamRanking: team, memberRankings: worse, memberCount: 3, spokeCount: 3, minorityOk: true });
  assert.strictEqual(r.A, 20);
  assert.strictEqual(r.B, 30);      // 개선폭 82×1.5 → 상한 20 + 보너스 10
  assert.strictEqual(r.C1, 15);
  assert.strictEqual(r.C2, 15);
  assert.strictEqual(r.total, 80);
});

test('팀이 개인보다 못하면 시너지 0, 발언 누락 -3씩', () => {
  const r = g.scoreTeam({ teamRanking: reversed, memberRankings: [answer], memberCount: 6, spokeCount: 4, minorityOk: false });
  assert.strictEqual(r.A, 0);
  assert.strictEqual(r.B, 0);
  assert.strictEqual(r.C1, 9);
  assert.strictEqual(r.C2, 0);
  assert.strictEqual(r.total, 9);
});

test('개인 제출이 없으면 시너지 0 (오류 없이)', () => {
  const r = g.scoreTeam({ teamRanking: answer, memberRankings: [], memberCount: 2, spokeCount: 2, minorityOk: false });
  assert.strictEqual(r.B, 0);
  assert.strictEqual(r.A, 40);
});

test('순위표 정렬과 동점 처리', () => {
  const s = g.newState();
  const add = (id, team, ranking) => { s.players[id] = { id, name: id, team, joinedAt: Number(id.slice(1)), ranking }; };
  add('p1', 1, reversed); add('p2', 1, reversed);
  add('p3', 2, reversed); add('p4', 2, reversed);
  g.ensureTeam(s, 1).ranking = answer;
  g.ensureTeam(s, 2).ranking = reversed;
  const res = g.computeResults(s);
  assert.strictEqual(res.teams[0].no, 1);
  assert.strictEqual(res.teams[0].place, 1);
  assert.strictEqual(res.teams[1].place, 2);
});
