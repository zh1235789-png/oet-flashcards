import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, assertLoads, norm } from './harness.mjs';

const app = () => loadApp({ today: '2026-10-21T09:00:00+09:00' });

test('ROLEPLAYS は Card01〜24 が1枚ずつそろう', () => {
  const ids = norm(app().$('ROLEPLAYS')).map(r => r.id);
  assert.deepEqual(ids, Array.from({ length: 24 }, (_, i) => String(i + 1).padStart(2, '0')));
});

test('各カードの全Taskがどこかのセリフで扱われる', () => {
  for (const r of norm(app().$('ROLEPLAYS'))) {
    const used = new Set(r.steps.flatMap(s => [].concat(s.t || [])));
    for (let n = 1; n <= r.tasks.length; n++) assert.ok(used.has(n), `Card${r.id} Task${n} が未使用`);
    for (const s of r.steps) for (const n of [].concat(s.t || [])) {
      assert.ok(n >= 0 && n <= r.tasks.length, `Card${r.id} に存在しないTask${n}`);
    }
  }
});

test('セリフは既知の段階のみ・最後は4パーツの締め', () => {
  const a = app();
  const stages = norm(a.$('RP_STAGES'));
  for (const r of norm(a.$('ROLEPLAYS'))) {
    for (const s of r.steps) {
      assert.ok(stages.includes(s.s), `Card${r.id} 未知の段階 ${s.s}`);
      assert.ok(s.jp && s.en, `Card${r.id} 空のセリフ`);
    }
    const last = r.steps.at(-1);
    assert.equal(last.s, '締め', `Card${r.id} が締めで終わらない`);
    assert.match(last.en, /^So, to summarise/, `Card${r.id} 要約がない`);
    assert.match(last.en, /Do you have any other questions before we finish\?$/, `Card${r.id} 最終質問が最後にない`);
  }
});

test('ロールプレイの進捗キーは通常カードと衝突しない', () => {
  const a = app();
  const keys = norm(a.$('CARDS')).map(c => a.cardKey(c));
  for (const r of norm(a.$('ROLEPLAYS'))) r.steps.forEach((_, k) => keys.push(a.cardKey(norm(a.rpCard(r, k)))));
  assert.equal(new Set(keys).size, keys.length);
});

test('ロールプレイ選択中: 0=カード画面, 1..N=セリフ, N+1=通し', () => {
  const a = app();
  a.$('state.rp = "05"; rebuildOrder();');
  const n = a.$('currentRP().steps.length');
  assert.equal(a.$('state.order.length'), n + 2);
  assert.equal(a.$('currentCard()'), null);               // ロールカード画面
  a.$('state.index = 1');
  assert.equal(a.$('currentCard().cat'), '🎭Card05');
  assert.equal(a.$('currentCard().s'), '導入');
  a.$(`state.index = ${n + 1}`);
  assert.equal(a.$('currentCard()'), null);               // 通し画面
});

test('前回ロールプレイを選んでいても起動できる', () => {
  const a = assertLoads({ storage: { oet_last_cat: 'rp:14' } });
  assert.equal(a.$('state.rp'), '14');
  const b = assertLoads({ storage: { oet_last_cat: 'rp:99' } });   // 存在しない番号は通常モードへ
  assert.equal(b.$('state.rp'), null);
});

test('下のタブ: 開いたものからタブが決まり、フレーズとロールプレイは最後のものを覚える', () => {
  const a = assertLoads({ storage: { oet_last_cat: 'rp:14' } });
  assert.equal(a.$('tab'), 'rp');
  assert.equal(a.tabOf('daily'), 'today');
  assert.equal(a.tabOf('all'), 'phrases');
  a.openTab('phrases');
  assert.equal(a.$('tab'), 'phrases');
  assert.equal(a.$('state.rp'), null);
  a.openTab('rp');
  assert.equal(a.$('state.rp'), '14', '最後に開いたロールプレイに戻らない');
  a.openTab('today');
  assert.equal(a.$('state.category'), 'daily');
  a.openTab('settings');
  assert.equal(a.$('tab'), 'settings');
  assert.equal(a.$('state.category'), 'daily', '設定タブで学習中の状態が変わった');
});

test('下のタブ: 次に開いたときは最後に開いていたタブ・カードで始まる', () => {
  const a = assertLoads({ storage: { oet_last_cat: 'rp:14' } });
  a.openTab('phrases'); a.openTab('rp');
  const saved = norm(a.$('JSON.parse(JSON.stringify(Object.fromEntries(["oet_last_cat","oet_last_phrase","oet_last_rp"].map(k => [k, store.get(k)]))))'));
  const b = assertLoads({ storage: saved });
  assert.equal(b.$('tab'), 'rp');
  assert.equal(b.$('state.rp'), '14');
  b.openTab('phrases');
  assert.equal(b.$('state.category'), 'all');
  b.openTab('today');
  const c = assertLoads({ storage: norm(b.$('Object.fromEntries(["oet_last_cat","oet_last_phrase","oet_last_rp"].map(k => [k, store.get(k)]))')) });
  assert.equal(c.$('tab'), 'today');
  c.openTab('rp');
  assert.equal(c.$('state.rp'), '14', 'ロールプレイの続きが消えた');
});

test('重要度: 24枚すべてに0〜3と理由があり、一覧は☆の多い順', () => {
  const a = app();
  const imp = norm(a.$('RP_IMP'));
  for (const r of norm(a.$('ROLEPLAYS'))) {
    assert.ok(imp[r.id], `Card${r.id} に重要度がない`);
    assert.ok([0, 1, 2, 3].includes(imp[r.id][0]) && imp[r.id][1], `Card${r.id} の重要度が不正`);
  }
  const order = norm(a.$('RP_SORTED')).map(r => imp[r.id][0]);
  assert.deepEqual(order, order.slice().sort((x, y) => y - x));
  const opts = a.$('RP_OPTS');
  assert.ok(opts.indexOf('Card05') < opts.indexOf('Card02'), '☆☆☆が☆なしより後');
  assert.match(opts, /☆☆☆ Card05/);
});

test('重要度: 初めてロールプレイを開くと☆☆☆の先頭・☆の表記', () => {
  const a = assertLoads({ today: '2026-10-21T09:00:00+09:00' });
  a.openTab('rp');
  assert.equal(a.$('state.rp'), norm(a.$('RP_SORTED'))[0].id);
  assert.equal(a.rpImp(a.$('state.rp')), 3);
  assert.equal(a.rpStars(0), '☆なし');
  assert.equal(a.rpStars(3), '☆☆☆');
  a.$('applySelection("rp:13"); rebuildOrder(); render()');   // 描画で落ちない
  assert.equal(a.$('state.rp'), '13');
});

// ---- 🎭 今日のロールプレイ ----
const on = (day) => assertLoads({ today: day + 'T09:00:00+09:00' });

test('今日のロールプレイ: 記録が無ければ☆の多い順の先頭1枚', () => {
  const a = on('2026-11-15');
  assert.equal(a.rpDailyPick({}, '2026-11-15'), norm(a.$('RP_SORTED'))[0].id);
  assert.equal(a.rpImp(a.rpDailyPick({}, '2026-11-15')), 3);
});

test('今日のロールプレイ: 言えたら翌日は次のカード、✗は翌日も同じカード', () => {
  const a = on('2026-11-16');
  const ids = norm(a.$('RP_SORTED')).map(r => r.id);
  assert.equal(a.rpDailyPick({ [ids[0]]: { ok: '2026-11-15', ts: 1 } }, '2026-11-16'), ids[1]);
  const ng = { [ids[0]]: { ok: '', ng: '2026-11-15', ts: 1 } };
  assert.equal(a.rpDailyPick(ng, '2026-11-16'), ids[0]);
  assert.ok(norm(a.rpDailyStatus(ng, '2026-11-16')).carried);
});

test('今日のロールプレイ: 通しで言えたら同じ日に次のカードへ進め、開き直しても続きのまま', () => {
  const a = on('2026-11-15');
  const ids = norm(a.$('RP_SORTED')).map(r => r.id);
  assert.equal(a.todayRpId(), ids[0]);
  a.nextRpDaily();                       // 言う前は進めない
  assert.equal(a.todayRpId(), ids[0]);
  a.recordRpDaily(ids[0], true);
  assert.equal(norm(a.$('state.rpDaily'))[ids[0]].ok, '2026-11-15');
  a.nextRpDaily();
  assert.equal(a.todayRpId(), ids[1]);
  a.recordRpDaily(ids[1], false);
  assert.equal(norm(a.$('state.rpDaily'))[ids[1]].ng, '2026-11-15');
  a.recordRpDaily(ids[5], true);         // 今日出していないカードは記録しない
  assert.ok(!(ids[5] in norm(a.$('state.rpDaily'))));
  const b = assertLoads({ today: '2026-11-15T21:00:00+09:00', storage: { oet_flashcards_v1: a.$('store.get(LS_KEY)') } });
  assert.equal(b.todayRpId(), ids[1]);
  // 翌日：1枚目は言えたので外れ、2枚目（✗）が出る
  const c = assertLoads({ today: '2026-11-16T07:00:00+09:00', storage: { oet_flashcards_v1: a.$('store.get(LS_KEY)') } });
  assert.equal(c.todayRpId(), ids[1]);
  assert.equal(c.rpRoundNow(), 0);
});

test('今日のロールプレイ: 全部言えたら言えた日が古いものから戻る・同期とリセット', () => {
  const a = on('2026-12-31');
  const ids = norm(a.$('RP_SORTED')).map(r => r.id);
  const rec = {};
  ids.forEach((id, n) => { rec[id] = { ok: n === 9 ? '2026-11-01' : '2026-12-01', ts: n }; });
  assert.equal(a.rpDailyPick(rec, '2026-12-31'), ids[9]);
  const doc = norm(a.syncDoc());
  assert.ok(doc.rpDaily && doc.rpRound);
  a.$('state.rpDaily = {}; state.ts = {}');
  a.mergeRemote({ rpDaily: { '05': { ok: '2026-12-30', ts: Date.now() } }, rpRound: { d: '2026-12-31', n: 0 } });
  assert.equal(norm(a.$('state.rpDaily'))['05'].ok, '2026-12-30');
  a.$('document.getElementById("resetBtn")');   // 描画・関数が落ちないこと
  a.$('render(); renderRpDailyBar()');
});
