'use strict';
/**
 * Модуль выводов. Чистые функции без DOM и текста интерфейса.
 * Вход — опубликованный снимок Ledger.report, цель по марже, версия. Деньги в копейках,
 * значения на единицу могут быть дробными копейками: округление только при отображении.
 *
 * @typedef {{amount:number, unit:'kopecks'|'kopecks_per_unit'}} Effect
 * @typedef {{
 *   type:'loss'|'stockout'|'sku'|'expense'|'goal',
 *   condition:string, scope:Object, effect:Effect|null,
 *   formula:string, sources:number[], data:Object
 * }} Insight
 */
const Insights = (L => {
  const MARKETS = Object.keys(L.channels);
  const SKUS = Object.keys(L.products);
  const HALF_KOPECK = 0.5;
  const RANK = {loss: 0, stockout: 1, sku: 2, expense: 3};

  const pick = (rows, key, value) => rows.filter(r => r[key] === value);
  const ids = rows => rows.map(r => r.id);

  /**
   * Убыточные продажи периода.
   * @param {Object} report снимок Ledger.report
   * @returns {Insight|null}
   */
  function loss(report) {
    const rows = report.rows.filter(r => r.profit < 0);
    if (!rows.length) return null;
    const amount = -rows.reduce((s, r) => s + r.profit, 0);
    return {type: 'loss', condition: 'profit < 0', scope: {from: report.from, to: report.to},
      effect: {amount, unit: 'kopecks'}, formula: 'Σ(выручка − FIFO − расходы) по продажам с отрицательной прибылью',
      sources: ids(rows), data: {count: rows.length}};
  }

  /**
   * Товары, у которых на конец периода не осталось ни одной единицы. Факт, без прогноза поставки.
   * @param {Object} report снимок Ledger.report
   * @returns {Insight[]}
   */
  function stockout(report) {
    return SKUS.flatMap(sku => {
      const lots = pick(report.lots, 'sku', sku);
      if (!lots.length || lots.some(l => l.left)) return [];
      return [{type: 'stockout', condition: 'остаток = 0', scope: {sku, on: report.to}, effect: null,
        formula: 'поступило − списано = 0', sources: ids(lots), data: {sku}}];
    });
  }

  /**
   * Сравнение одного SKU на двух площадках за единицу.
   * Вклад Ozon относительно WB: Δцены − ΔFIFO − Δрасходов = Δприбыли.
   * @param {Object} report снимок Ledger.report
   * @returns {Insight[]} по одному на каждый сопоставимый SKU
   */
  function sku(report) {
    return SKUS.flatMap(code => {
      const rows = pick(report.rows, 'sku', code);
      const side = MARKETS.map(m => {
        const own = pick(rows, 'market', m), t = L.totals(own);
        return {market: m, qty: t.qty, sales: own.length,
          price: t.qty && t.revenue / t.qty, cost: t.qty && t.cost / t.qty,
          expense: t.qty && t.expense / t.qty, profit: t.qty && t.profit / t.qty};
      });
      if (side.some(s => !s.qty)) return [];
      const [a, b] = side;
      const parts = {price: a.price - b.price, fifo: -(a.cost - b.cost), expense: -(a.expense - b.expense)};
      const gap = a.profit - b.profit;
      const winner = Math.abs(gap) < HALF_KOPECK ? null : gap > 0 ? a.market : b.market;
      return [{type: 'sku', condition: 'продажи SKU есть на обеих площадках', scope: {sku: code, markets: [a.market, b.market]},
        effect: {amount: Math.abs(gap), unit: 'kopecks_per_unit'},
        formula: 'Δприбыль/шт = Δцена/шт − ΔFIFO/шт − Δрасходы/шт',
        sources: ids(rows), data: {sides: side, parts, gap, winner}}];
    });
  }

  /**
   * Самые высокие расходы площадки в рублях и в доле выручки. Это два разных вопроса.
   * @param {Object} report снимок Ledger.report
   * @returns {Insight|null} null, если сравнивать не с чем
   */
  function expense(report) {
    const side = MARKETS.map(m => {
      const own = pick(report.rows, 'market', m), t = L.totals(own);
      return {market: m, expense: t.expense, revenue: t.revenue, qty: t.qty,
        share: t.revenue ? t.expense / t.revenue : null,
        items: Object.fromEntries(L.fees.map(f => [f, t[f]])), sales: ids(own)};
    }).filter(s => s.qty);
    if (side.length < 2) return null;
    const leader = key => {
      const known = side.filter(s => s[key] != null);
      const top = Math.max(...known.map(s => s[key]));
      const best = known.filter(s => s[key] === top);
      return best.length === 1 ? best[0].market : null;
    };
    const byAmount = leader('expense'), byShare = leader('share');
    const top = side.find(s => s.market === byAmount);
    return {type: 'expense', condition: 'есть продажи минимум на двух площадках', scope: {from: report.from, to: report.to},
      effect: top ? {amount: top.expense, unit: 'kopecks'} : null,
      formula: 'доля = расходы площадки / выручка площадки',
      sources: ids(report.rows), data: {sides: side, byAmount, byShare}};
  }

  /**
   * Целевая маржа без изменения проводок. Выручка и FIFO неизменны, влияние на спрос не моделируется.
   * @param {Object} report снимок Ledger.report
   * @param {number} target целый процент 0–100
   * @returns {Insight}
   */
  function goal(report, target) {
    const t = report.total;
    if (!t.revenue) return {type: 'goal', condition: 'нет выручки', scope: {goal: target}, effect: null,
      formula: 'маржа не определена', sources: [], data: {goal: target, status: 'no-sales'}};
    const {limit, gap} = L.budget(t, target);
    const status = limit < 0 ? 'impossible' : gap > 0 ? 'gap' : 'headroom';
    const amount = status === 'impossible' ? -limit : Math.abs(gap);
    return {type: 'goal', condition: 'цель ' + target + '%', scope: {goal: target},
      effect: {amount, unit: 'kopecks'}, formula: 'предел = ⌊выручка × (100 − цель) / 100⌋ − FIFO',
      sources: ids(report.rows), data: {goal: target, limit, gap, status, expense: t.expense}};
  }

  /**
   * Все выводы снимка.
   * @param {Object} report снимок Ledger.report
   * @param {{goal?:number, version?:number}} options
   * @returns {{version:number, from:string, to:string, goal:number, items:Insight[]}}
   */
  function analyze(report, {goal: target = 25, version = 0} = {}) {
    const items = [loss(report), ...stockout(report), ...sku(report), expense(report), goal(report, target)].filter(Boolean);
    return {version, from: report.from, to: report.to, goal: target, items};
  }

  /**
   * До limit выводов для сводки. Убыток важнее оптимизации, цель уже видна в главном блоке.
   * Эффекты не складываются: каждый показывает свою сумму.
   * @param {{items:Insight[]}} result результат analyze
   * @param {number} limit
   * @param {string|null} focusSku выбранный пользователем товар для сравнения
   * @returns {Insight[]}
   */
  function highlight(result, limit = 2, focusSku = null) {
    const skus = result.items.filter(i => i.type === 'sku');
    const chosen = skus.find(i => i.scope.sku === focusSku) || skus[0];
    const ranked = result.items.filter(i => i.type in RANK && (i.type !== 'sku' || i === chosen))
      .sort((a, b) => RANK[a.type] - RANK[b.type]);
    return ranked.slice(0, limit);
  }

  return {analyze, highlight, loss, stockout, sku, expense, goal};
})(typeof Ledger !== 'undefined' ? Ledger : require('./ledger'));
if (typeof module !== 'undefined') module.exports = Insights;
