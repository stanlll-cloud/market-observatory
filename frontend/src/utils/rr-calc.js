/**
 * 开单前盈亏比计算（USDT 本位永续，线性合约）
 * 纯函数，无依赖。浏览器：window.calcTrade；Node：require('./rr-calc.js')
 *
 * 输入
 *   side       'long' | 'short'
 *   entry      入场价
 *   stop       认错价（必填，没有它就没有盈亏比）
 *   tp1, tp2   止盈价，tp2 可不填
 *   tp1Pct     到 TP1 平掉的百分比，默认 50；没填 tp2 时按 100 算
 *   margin     保证金 U
 *   leverage   倍率
 *   equity     账户总额 U（可不填；不填就不算建议仓位）
 *   riskPct    一单最多亏账户的百分之几，默认 1
 *   feePct     单边手续费 %，默认 0.05
 *   fundingPct 每 8 小时资金费率 %，正数=多付空，默认 0.01
 *   holdDays   预计拿几天，默认 3
 *   mmrPct     维持保证金率 %，默认 1（只用来估强平价）
 *   minRR      最低盈亏比，默认 1.5
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.calcTrade = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var DEFAULTS = { tp1Pct: 50, riskPct: 1, feePct: 0.05, fundingPct: 0.01, holdDays: 3, mmrPct: 1, minRR: 1.5 };
  function has(v) { return v !== undefined && v !== null && v !== '' && isFinite(Number(v)); }

  return function calcTrade(input) {
    var p = {}, k;
    for (k in DEFAULTS) p[k] = has(input[k]) ? Number(input[k]) : DEFAULTS[k];
    ['entry', 'stop', 'tp1', 'tp2', 'margin', 'leverage', 'equity'].forEach(function (n) {
      p[n] = has(input[n]) ? Number(input[n]) : null;
    });
    p.side = input.side;

    var errors = [], d = p.side === 'long' ? 1 : p.side === 'short' ? -1 : 0;
    if (!d) errors.push('方向只能是做多或做空');
    if (!(p.entry > 0)) errors.push('填入场价');
    if (!(p.stop > 0)) errors.push('填认错价，没有它算不出盈亏比');
    if (!(p.tp1 > 0)) errors.push('填 TP1');
    if (!(p.margin > 0)) errors.push('填保证金');
    if (!(p.leverage > 0)) errors.push('填倍率');
    if (p.tp2 !== null && !(p.tp2 > 0)) errors.push('TP2 要大于 0，不用就留空');
    if (p.tp1Pct <= 0 || p.tp1Pct > 100) errors.push('TP1 平仓比例要在 1 到 100 之间');
    ['riskPct', 'feePct', 'holdDays', 'mmrPct', 'minRR'].forEach(function (n) {
      if (p[n] < 0) errors.push('手续费、天数、风险比例不能是负数');
    });
    if (!errors.length) {
      if ((p.entry - p.stop) * d <= 0) errors.push(d > 0 ? '做多的认错价要低于入场价' : '做空的认错价要高于入场价');
      if ((p.tp1 - p.entry) * d <= 0) errors.push(d > 0 ? '做多的 TP1 要高于入场价' : '做空的 TP1 要低于入场价');
      if (p.tp2 !== null && (p.tp2 - p.tp1) * d <= 0) errors.push('TP2 要比 TP1 更远');
    }
    if (errors.length) return { ok: false, errors: errors.filter(function (e, i, a) { return a.indexOf(e) === i; }) };

    var fee = p.feePct / 100;
    var notional = p.margin * p.leverage;              // 名义仓位
    var qty = notional / p.entry;                      // 数量
    var w1 = p.tp2 === null ? 1 : p.tp1Pct / 100, w2 = 1 - w1;

    // 资金费：只算要付的，收到的不计入（保守）
    var fundingUnit = Math.max(0, d * p.fundingPct / 100) * p.entry * 3 * p.holdDays;

    // 每 1 个币的净亏、净赚
    var lossUnit = Math.abs(p.entry - p.stop) + fee * (p.entry + p.stop) + fundingUnit;
    var exitAvg = w1 * p.tp1 + w2 * (p.tp2 === null ? 0 : p.tp2);
    var winUnit = (exitAvg - p.entry) * d - fee * (p.entry + exitAvg) - fundingUnit;
    // 只到 TP1，剩下的回到入场价平掉
    var exitTp1Only = w1 * p.tp1 + w2 * p.entry;
    var winTp1Unit = (exitTp1Only - p.entry) * d - fee * (p.entry + exitTp1Only) - fundingUnit;

    var loss = qty * lossUnit, win = qty * winUnit, winTp1 = qty * winTp1Unit;
    var rr = winUnit / lossUnit;

    // 估算强平价（逐仓、不补保证金）
    var mmr = p.mmrPct / 100;
    var liq = d > 0 ? p.entry * (1 - 1 / p.leverage) / (1 - mmr) : p.entry * (1 + 1 / p.leverage) / (1 + mmr);
    if (liq < 0) liq = 0;
    var liqFirst = (p.stop - liq) * d <= 0;            // 还没到认错价就先爆仓

    // 按「最多亏多少」倒推仓位
    var budget = null, maxMargin = null;
    if (p.equity > 0) {
      budget = p.equity * p.riskPct / 100;
      maxMargin = budget / lossUnit * p.entry / p.leverage;
    }

    var reasons = [], verdict = 'open';
    if (rr < p.minRR) { verdict = 'skip'; reasons.push('盈亏比不到 ' + p.minRR); }
    if (liqFirst) { verdict = 'skip'; reasons.push('还没到认错价就会先爆仓，要降倍率'); }
    if (verdict === 'open' && budget !== null && loss > budget * 1.005) {
      verdict = 'resize'; reasons.push('仓位太大，到认错价会亏超过上限');
    }

    // 要达到最低盈亏比，入场价最差能到哪（止盈、认错价不变）
    // 做多 (X-e)-f(e+X)-F = m[(e-s)+f(e+s)+F]，做空对称；F 按当前入场价近似
    var m = p.minRR, F = fundingUnit, X = exitAvg, s = p.stop, entryLimit;
    if (d > 0) entryLimit = (X * (1 - fee) - F + m * (s * (1 - fee) - F)) / ((1 + fee) * (1 + m));
    else entryLimit = (X * (1 + fee) + F + m * (s * (1 + fee) + F)) / ((1 - fee) * (1 + m));

    return {
      ok: true, verdict: verdict, reasons: reasons,
      notional: notional, qty: qty,
      loss: loss, win: win, winTp1Only: winTp1,
      lossPctOfMargin: loss / p.margin * 100,
      lossPctOfEquity: p.equity > 0 ? loss / p.equity * 100 : null,
      rr: rr,
      rrTp1Only: winTp1Unit / lossUnit,
      breakevenWinRate: rr > 0 ? 100 / (1 + rr) : 100,
      liqPrice: liq, liqBeforeStop: liqFirst,
      riskBudget: budget, maxMargin: maxMargin,
      entryLimit: entryLimit
    };
  };
});
