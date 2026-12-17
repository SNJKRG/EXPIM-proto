'use strict';
const {test} = require('node:test');
const a = require('node:assert/strict');
const L = require('../src/ledger');
const I = require('../src/insights');

const initial = L.seed();
const edited = (id, patch) => L.change(initial, {...initial.find(r => r.id === id), ...patch}).next;
const of = (result, type) => result.items.filter(i => i.type === type);
const run = (data, from, to, goal = 25) => {
  const [lo, hi] = L.bounds(data);
  return I.analyze(L.report(data, from ?? lo, to ?? hi), {goal});
};

test('Исходные данные: расходы, товар А, цель 25%, без ложных предупреждений', () => {
  const r = run(initial);
  const [cost] = of(r, 'expense');
  a.equal(cost.data.byAmount, 'Ozon');
  a.equal(cost.data.byShare, 'WB');
  const share = Object.fromEntries(cost.data.sides.map(s => [s.market, [s.expense, (100 * s.share).toFixed(2)]]));
  a.deepEqual(share, {Ozon: [99000, '18.33'], WB: [30000, '20.00']});

  const [sku] = of(r, 'sku');
  a.equal(sku.scope.sku, 'A');
  a.deepEqual(sku.data.parts, {price: 0, fifo: 10000, expense: 2500});
  a.equal(sku.data.gap, 12500);
  a.equal(sku.data.winner, 'Ozon');
  a.deepEqual(sku.data.sides.map(s => [s.qty, s.sales]), [[2, 1], [1, 1]]);
  a.deepEqual(sku.sources, [4, 5]);

  const [goal] = of(r, 'goal');
  a.deepEqual([goal.data.limit, goal.data.status, goal.effect.amount], [117500, 'gap', 11500]);
  a.equal(of(r, 'loss').length + of(r, 'stockout').length, 0);
  a.deepEqual(I.highlight(r).map(i => i.type), ['sku', 'expense']);
});

test('Цель: дефицит, недостижимость даже без расходов, запас', () => {
  a.deepEqual(of(run(initial, undefined, undefined, 30), 'goal')[0].effect.amount, 46000);
  const impossible = of(run(initial, undefined, undefined, 50), 'goal')[0];
  a.deepEqual([impossible.data.status, impossible.effect.amount], ['impossible', 55000]);
  const reached = of(run(initial, undefined, undefined, 20), 'goal')[0];
  a.equal(reached.data.status, 'headroom');
  a.equal(reached.effect.amount, L.budget(L.report(initial).total, 20).limit - 129000);
  a.deepEqual(initial, L.seed());
});

test('Смена периода: условие сравнения исчезает, деления на ноль нет', () => {
  const day = run(initial, '2026-12-06', '2026-12-06');
  a.equal(of(day, 'sku').length, 0);
  a.equal(of(day, 'expense').length, 0);
  const empty = run(initial, '2026-12-01', '2026-12-04');
  a.deepEqual(empty.items.map(i => i.type), ['goal']);
  a.equal(empty.items[0].data.status, 'no-sales');
  a.deepEqual(I.highlight(empty), []);
});

test('Правка операции: равенство без победителя, убыток, смена знака, исчезновение условия', () => {
  const parity = of(run(edited(4, {price: 137500})), 'sku')[0];
  a.equal(parity.data.winner, null);
  a.equal(parity.data.gap, 0);
  a.deepEqual(parity.data.parts, {price: -12500, fifo: 10000, expense: 2500});

  const lossData = edited(4, {price: 90000});
  const lossResult = run(lossData);
  const [loss] = of(lossResult, 'loss');
  a.deepEqual([loss.data.count, loss.effect.amount, loss.sources], [1, 55000, [4]]);
  a.equal(I.highlight(lossResult)[0].type, 'loss');
  a.equal(L.report(lossData).total.profit, 41000);

  const negative = run(edited(4, {price: 50000}));
  a.equal(of(negative, 'loss')[0].effect.amount, 135000);
  a.equal(of(negative, 'goal')[0].data.status, 'impossible');
  a.equal(of(negative, 'sku')[0].data.winner, 'WB');

  a.equal(of(run(edited(4, {price: 150000})), 'loss').length, 0);
});

test('Остаток исчерпан: факт без прогноза, и только для этого товара', () => {
  const last = L.change(initial, {...initial[4], id: 7, date: '2026-12-07', price: 150050, commission: 10050, shipping: 0, ads: 0}).next;
  const r = run(last);
  const out = of(r, 'stockout');
  a.deepEqual(out.map(i => [i.scope.sku, i.scope.on, i.effect]), [['A', '2026-12-07', null]]);
  a.deepEqual(of(run(last, '2026-12-01', '2026-12-06'), 'stockout'), []);
});

test('Сумма вывода совпадает с отчётом и переживает JSON', () => {
  const report = L.report(initial);
  const r = I.analyze(report, {goal: 25, version: 3});
  a.deepEqual(JSON.parse(JSON.stringify(r)), r);
  const cost = of(r, 'expense')[0].data.sides;
  a.equal(cost.reduce((s, x) => s + x.expense, 0), report.total.expense);
  const sku = of(r, 'sku')[0].data.sides;
  a.equal(sku.reduce((s, x) => s + x.profit * x.qty, 0), L.totals(report.rows.filter(x => x.sku === 'A')).profit);
});
