// 📌 今日の5フレーズ：毎日5つ、言えなかったものは翌日も出る
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, assertLoads, norm } from './harness.mjs';

const at = (day) => loadApp({ today: day + 'T09:00:00+09:00' });
const pickKeys = (a, daily, day) => norm(a.dailyPick(daily, day)).map(i => a.cardKey(a.$('CARDS')[i]));
const pool = (a) => norm(a.dailyPool());

test('対象は⭐最優先のフレーズだけ（ルール・禁止句カードは除く）', () => {
  const a = at('2026-11-11');
  const cards = norm(a.$('CARDS'));
  const p = pool(a);
  assert.ok(p.length >= 30);
  assert.ok(p.every(i => cards[i].cat === '⭐最優先' && !cards[i].en.startsWith('(')));
});

test('記録が無ければ優先度の順に先頭5つ', () => {
  const a = at('2026-11-11');
  assert.equal(JSON.stringify(norm(a.dailyPick({}, '2026-11-11'))), JSON.stringify(pool(a).slice(0, 5)));
});

test('言えたものは翌日外れ、✗と未着手は翌日も出る', () => {
  const a = at('2026-11-12');
  const k = pickKeys(a, {}, '2026-11-11');
  const daily = {
    [k[0]]: { ok: '2026-11-11', ng: '', ts: 1 },
    [k[1]]: { ok: '', ng: '2026-11-11', ts: 2 },
    [k[2]]: { ok: '2026-11-11', ng: '', ts: 3 },
  };
  const next = pickKeys(a, daily, '2026-11-12');
  assert.equal(next.length, 5);
  assert.ok(!next.includes(k[0]) && !next.includes(k[2]), '言えたものが残った');
  for (const x of [k[1], k[3], k[4]]) assert.ok(next.includes(x), '✗か未着手が消えた');
  const st = a.dailyStatus(daily, '2026-11-12');
  assert.equal(st.carried, 1);
  assert.equal(st.done, 0);
});

test('同じ日のうちは印を付けても5つの顔ぶれが変わらない', () => {
  const a = at('2026-11-11');
  const before = pickKeys(a, {}, '2026-11-11');
  const daily = {};
  before.forEach((k, i) => { daily[k] = i % 2 ? { ok: '', ng: '2026-11-11', ts: i } : { ok: '2026-11-11', ng: '', ts: i }; });
  assert.equal(pickKeys(a, daily, '2026-11-11').join('|'), before.join('|'));
  assert.equal(a.dailyStatus(daily, '2026-11-11').done, 3);
});

test('全部言えたら、言えた日が古いものから復習に戻る', () => {
  const a = at('2026-12-31');
  const cards = a.$('CARDS');
  const daily = {};
  pool(a).forEach((i, n) => { daily[a.cardKey(cards[i])] = { ok: n === 7 ? '2026-11-01' : '2026-11-20', ng: '', ts: n }; });
  const got = norm(a.dailyPick(daily, '2026-12-31'));
  assert.equal(got.length, 5);
  assert.equal(got[0], pool(a)[7]);
});

test('markKnown/markReview は今日の5つに入るカードだけ記録する', () => {
  const a = at('2026-11-11');
  a.$('state.category = "daily"; state.rp = null; rebuildOrder()');
  a.markReview();   // 1枚目 ✗
  a.markKnown();    // 2枚目 ✓
  const d = norm(a.$('state.daily'));
  const k = pickKeys(a, {}, '2026-11-11');
  assert.equal(d[k[0]].ng, '2026-11-11');
  assert.equal(d[k[1]].ok, '2026-11-11');
  a.$('state.category = "all"; rebuildOrder(); state.index = 300');
  const other = norm(a.$('CARDS')).findIndex(c => c.cat !== '⭐最優先');
  a.$(`state.order = [${other}]; state.index = 0`);
  a.markKnown();
  assert.equal(Object.keys(norm(a.$('state.daily'))).length, 2, '5つ以外のカードを記録した');
});

test('同期: 今日の記録もカード単位で新しい方を採用し、リセット前は捨てる', () => {
  const a = at('2026-11-11');
  const got = norm(a.mergeDaily(
    { x: { ok: '2026-11-10', ts: 100 }, y: { ng: '2026-11-10', ts: 300 }, old: { ok: '2026-11-01', ts: 5 } },
    { x: { ng: '2026-11-11', ts: 200 }, y: { ok: '2026-11-11', ts: 250 }, z: { ok: '2026-11-11', ts: 400 } },
    10));
  assert.equal(got.x.ng, '2026-11-11');
  assert.equal(got.y.ng, '2026-11-10');
  assert.equal(got.z.ok, '2026-11-11');
  assert.ok(!('old' in got));
  assert.ok(norm(a.syncDoc()).daily);
});

test('初回は今日の5フレーズで開く・保存した記録を読み戻す', () => {
  const a = assertLoads({ today: '2026-11-11T09:00:00+09:00' });
  assert.equal(a.$('state.category'), 'daily');
  const b = assertLoads({ today: '2026-11-11T09:00:00+09:00', storage: {
    oet_flashcards_v1: JSON.stringify({ known: {}, review: {}, ts: {}, daily: { 'q::w': { ok: '2026-11-10', ts: 1 } } }),
    oet_last_cat: 'all' } });
  assert.equal(b.$('state.category'), 'all');
  assert.equal(norm(b.$('state.daily'))['q::w'].ok, '2026-11-10');
});

test('全体の暗記進捗: 最後の印が✓だけ暗記済み、✗と未着手を分けて数える', () => {
  const a = at('2026-11-13');
  const cards = a.$('CARDS');
  const p = pool(a);
  const daily = {
    [a.cardKey(cards[p[0]])]: { ok: '2026-11-11', ng: '', ts: 1 },
    [a.cardKey(cards[p[1]])]: { ok: '2026-11-13', ng: '2026-11-12', ts: 2 },
    [a.cardKey(cards[p[2]])]: { ok: '', ng: '2026-11-12', ts: 3 },
  };
  const o = norm(a.dailyOverall(daily, '2026-11-13'));
  assert.equal(o.total, p.length);
  assert.equal(o.learned, 2);
  assert.equal(o.ng, 1);
  assert.equal(o.untouched, p.length - 3);
  assert.equal(o.remaining, p.length - 2);
  assert.equal(o.pct, Math.round(2 / p.length * 100));
  // 毎日5つで最短何日か（今日の分を1日と数える）
  assert.equal(o.days, Math.ceil((p.length - 2) / 5));
});

test('全体の暗記進捗: 記録なしは0%、全部言えたら残り0', () => {
  const a = at('2026-11-13');
  const cards = a.$('CARDS');
  assert.equal(norm(a.dailyOverall({}, '2026-11-13')).learned, 0);
  const all = {};
  pool(a).forEach((i, n) => { all[a.cardKey(cards[i])] = { ok: '2026-11-10', ng: '', ts: n }; });
  const o = norm(a.dailyOverall(all, '2026-11-13'));
  assert.equal(o.remaining, 0);
  assert.equal(o.days, 0);
  assert.equal(o.pct, 100);
});

test('5つ言えたら「次の5つへ」で続きの5つが出て、前の5つも今日の記録に残る', () => {
  const a = at('2026-11-15');
  a.$('state.category = "daily"; state.rp = null; rebuildOrder(); render()');
  const set1 = pickKeys(a, {}, '2026-11-15');
  assert.equal(a.dailyStatus(a.$('state.daily'), '2026-11-15', 0).done, 0);
  for (let n = 0; n < 5; n++) a.markKnown();
  const st = norm(a.dailyStatus(a.$('state.daily'), '2026-11-15', 0));
  assert.ok(st.done === 5 && st.more, '5つ言えたのに次へ進めない状態');
  a.nextDailySet();
  assert.equal(a.$('dailyRoundNow()'), 1);
  const set2 = norm(a.$('state.order')).map(i => a.cardKey(a.$('CARDS')[i]));
  assert.equal(set2.length, 5);
  assert.equal(JSON.stringify(set2), JSON.stringify(pool(a).slice(5, 10).map(i => a.cardKey(a.$('CARDS')[i]))));
  assert.ok(set2.every(k => !set1.includes(k)));
  assert.equal(a.$('state.index'), 0);
  // 2セット目の1枚目を✗にしても記録される
  a.markReview();
  assert.equal(norm(a.$('state.daily'))[set2[0]].ng, '2026-11-15');
  // 1セット目のカードの記録も消えていない
  assert.ok(set1.every(k => norm(a.$('state.daily'))[k].ok === '2026-11-15'));
  // 開き直しても2セット目のまま
  const saved = a.$('store.get(LS_KEY)');
  const b = assertLoads({ today: '2026-11-15T21:00:00+09:00', storage: { oet_flashcards_v1: saved, oet_last_cat: 'daily' } });
  assert.equal(b.$('dailyRoundNow()'), 1);
  assert.equal(JSON.stringify(norm(b.$('state.order')).map(i => b.cardKey(b.$('CARDS')[i]))), JSON.stringify(set2));
});

test('言い終えていないときは次の5つへ進めない・翌日は1セット目に戻り✗は持ち越す', () => {
  const a = at('2026-11-15');
  a.$('state.category = "daily"; state.rp = null; rebuildOrder()');
  a.markKnown(); a.markKnown();
  a.nextDailySet();
  assert.equal(a.$('dailyRoundNow()'), 0);
  // 2セット目まで進め、1枚✗にして翌日へ
  const set1 = pickKeys(a, {}, '2026-11-15');
  const daily = {};
  set1.forEach((k, i) => { daily[k] = { ok: '2026-11-15', ng: '', ts: i }; });
  const set2 = norm(a.dailyPick(daily, '2026-11-15', 1)).map(i => a.cardKey(a.$('CARDS')[i]));
  daily[set2[0]] = { ok: '', ng: '2026-11-15', ts: 9 };
  daily[set2[1]] = { ok: '2026-11-15', ng: '', ts: 10 };
  assert.equal(a.dailyRoundOf({ d: '2026-11-15', n: 1 }, '2026-11-16'), 0);
  const tomorrow = pickKeys(a, daily, '2026-11-16');
  assert.ok(tomorrow.includes(set2[0]), '✗が翌日に出ない');
  assert.ok(!tomorrow.includes(set2[1]) && set1.every(k => !tomorrow.includes(k)), '言えたものが翌日も出た');
});

test('同期: 何セット目かは新しい日付・同じ日なら進んでいる方', () => {
  const a = at('2026-11-15');
  assert.equal(norm(a.mergeRound({ d: '2026-11-15', n: 1 }, { d: '2026-11-15', n: 2 })).n, 2);
  assert.equal(norm(a.mergeRound({ d: '2026-11-15', n: 3 }, { d: '2026-11-14', n: 5 })).n, 3);
  assert.equal(norm(a.mergeRound({ d: '2026-11-15', n: 1 }, undefined)).n, 1);
  assert.ok(norm(a.syncDoc()).dailyRound);
});

// ---- 2026-12-05〜 ⭐最優先を一巡したら「復習3＋新規2」 ----
const allLearned = (a, day = '2026-12-01') => {
  const cards = a.$('CARDS'), d = {};
  pool(a).forEach((i, n) => { d[a.cardKey(cards[i])] = { ok: n < 10 ? '2026-11-20' : day, ng: '', ts: n }; });
  return d;
};
const cat = (a, i) => norm(a.$('CARDS'))[i].cat;

test('⭐最優先を全部やり終えたら、1セット＝⭐最優先の復習3つ＋新規2つ', () => {
  const a = at('2026-12-06');
  const daily = allLearned(a);
  assert.ok(a.dailyMixMode(daily, '2026-12-06'));
  const got = norm(a.dailyPick(daily, '2026-12-06'));
  assert.equal(got.length, 5);
  assert.deepEqual(got.slice(0, 3), pool(a).slice(0, 3), '復習は言えた日が古い順');
  const np = norm(a.nextPool());
  assert.deepEqual(got.slice(3), np.slice(0, 2), '新規は重要フレーズの先頭から');
  assert.ok(got.slice(3).every(i => cat(a, i) !== '⭐最優先'));
  // 2セット目は次の復習3つ＋次の新規2つ
  const s2 = norm(a.dailyPick(daily, '2026-12-06', 1));
  assert.deepEqual(s2, [...pool(a).slice(3, 6), ...np.slice(2, 4)]);
});

test('まだ⭐最優先に未着手があるうちは今まで通り⭐最優先だけ', () => {
  const a = at('2026-12-06');
  const daily = allLearned(a);
  delete daily[a.cardKey(a.$('CARDS')[pool(a)[20]])];
  assert.ok(!a.dailyMixMode(daily, '2026-12-06'));
  assert.ok(norm(a.dailyPick(daily, '2026-12-06')).every(i => cat(a, i) === '⭐最優先'));
});

test('重要フレーズは汎用カテゴリだけ・ルールカードは除く・カードの重複なし', () => {
  const a = at('2026-12-06');
  const np = norm(a.nextPool()), cards = norm(a.$('CARDS'));
  assert.ok(np.length >= 50);
  assert.ok(np.every(i => a.$('NEXT_CATS').includes(cards[i].cat) && !cards[i].en.startsWith('(')));
  assert.equal(new Set(np).size, np.length);
});

test('新規で✓は翌日から出ず、✗と復習で✗は翌日も出る', () => {
  const a = at('2026-12-06');
  a.$(`state.daily = ${JSON.stringify(allLearned(a))}; state.category = "daily"; state.rp = null; rebuildOrder()`);
  const set = norm(a.$('state.order'));
  a.markReview();            // 復習1 ✗
  a.markKnown(); a.markKnown();
  a.markKnown();             // 新規1 ✓
  a.markReview();            // 新規2 ✗
  const d = norm(a.$('state.daily'));
  const b = at('2026-12-07');
  const next = norm(b.dailyPick(d, '2026-12-07'));
  assert.ok(next.includes(set[0]), '復習で✗が翌日に出ない');
  assert.ok(next.includes(set[4]), '新規で✗が翌日に出ない');
  assert.ok(!next.includes(set[3]) && !next.includes(set[1]), '言えたものが翌日も出た');
  assert.ok(b.dailyMixMode(d, '2026-12-07'), '✗が1つあっても復習3＋新規2のまま');
});

test('同じ日のうちは印を付けても5つの顔ぶれが変わらない（復習3＋新規2）', () => {
  const a = at('2026-12-06');
  a.$(`state.daily = ${JSON.stringify(allLearned(a))}; state.category = "daily"; state.rp = null; rebuildOrder()`);
  const before = norm(a.$('state.order'));
  a.markReview(); a.markKnown(); a.markReview(); a.markKnown(); a.markKnown();
  assert.deepEqual(norm(a.dailyPick(a.$('state.daily'), '2026-12-06')), before);
  // 開き直しても同じ・全部済みなら完了画面（index=5）
  const b = assertLoads({ today: '2026-12-06T20:00:00+09:00', storage: { oet_flashcards_v1: a.$('store.get(LS_KEY)'), oet_last_cat: 'daily' } });
  assert.deepEqual(norm(b.$('state.order')), before);
  assert.equal(b.$('state.index'), 5);
});

test('印を付けたら、まだ印の無い次のカードへ進み、5つ済んだら完了画面・次の5つへ', () => {
  const a = at('2026-12-06');
  a.$(`state.daily = ${JSON.stringify(allLearned(a))}; state.category = "daily"; state.rp = null; rebuildOrder()`);
  a.$('state.index = 2'); a.markKnown();
  assert.equal(a.$('state.index'), 3);
  a.markKnown(); a.markReview();          // 3,4 → 先頭に戻って 0
  assert.equal(a.$('state.index'), 0);
  a.markKnown(); a.markKnown();
  assert.equal(a.$('state.index'), 5, '完了画面にならない');
  a.$('render()');
  a.nextDailySet();                        // ✗があっても5つ印を付ければ次へ
  assert.equal(a.$('dailyRoundNow()'), 1);
  assert.equal(a.$('state.index'), 0);
});

test('一巡後の全体進捗に重要フレーズの数が出る', () => {
  const a = at('2026-12-06');
  const o = norm(a.dailyOverall(allLearned(a), '2026-12-06'));
  assert.ok(o.mix);
  assert.equal(o.next.total, norm(a.nextPool()).length);
  assert.equal(o.next.learned, 0);
  assert.equal(o.remaining, 0);
});

test('最後のカードで→を押しても、未回答が残っていれば完了画面にならない', () => {
  const a = at('2026-12-06');
  a.$(`state.daily = ${JSON.stringify(allLearned(a))}; state.category = "daily"; state.rp = null; rebuildOrder()`);
  a.$('state.index = 4'); a.next();
  assert.equal(a.$('state.index'), 4);
  for (let n = 0; n < 5; n++) a.markKnown();
  a.$('state.index = 4'); a.next();
  assert.equal(a.$('state.index'), 5);
});
