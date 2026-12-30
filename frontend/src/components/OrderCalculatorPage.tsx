import { memo, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, Check, RotateCcw } from 'lucide-react';
import type { LangType } from '../types';
import { calcTrade, type CalcTradeSide, type CalcTradeVerdict } from '../utils/rrCalc';
import './OrderCalculatorPage.css';

interface Props {
  lang: LangType;
  currentSymbol: string;
  currentPrice: number;
  onBackToWorkbench: () => void;
}

interface OrderCalcState {
  side: CalcTradeSide;
  entry: string;
  stop: string;
  tp1: string;
  tp2: string;
  margin: string;
  leverage: string;
  equity: string;
  riskPct: string;
  tp1Pct: string;
  minRR: string;
  feePct: string;
  fundingPct: string;
  holdDays: string;
  mmrPct: string;
}

const STORAGE_KEY = 'obs_order_calc_v1';

const DEFAULT_STATE: OrderCalcState = {
  side: 'long',
  entry: '1500',
  stop: '1450',
  tp1: '1570',
  tp2: '1620',
  margin: '100',
  leverage: '3',
  equity: '1000',
  riskPct: '1',
  tp1Pct: '50',
  minRR: '1.5',
  feePct: '0.05',
  fundingPct: '0.01',
  holdDays: '3',
  mmrPct: '1',
};

const FIELD_KEYS: Array<Exclude<keyof OrderCalcState, 'side'>> = [
  'entry',
  'stop',
  'tp1',
  'tp2',
  'margin',
  'leverage',
  'equity',
  'riskPct',
  'tp1Pct',
  'minRR',
  'feePct',
  'fundingPct',
  'holdDays',
  'mmrPct',
];

function loadInitialState(): OrderCalcState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<Record<keyof OrderCalcState, unknown>>;
    const next: OrderCalcState = { ...DEFAULT_STATE };
    if (parsed.side === 'long' || parsed.side === 'short') {
      next.side = parsed.side;
    }
    for (const k of FIELD_KEYS) {
      if (parsed[k] !== undefined && parsed[k] !== null) {
        next[k] = String(parsed[k]);
      }
    }
    return next;
  } catch {
    return DEFAULT_STATE;
  }
}

function cleanVal(v: string): string {
  return v.replace(/,/g, '').trim();
}

function px(x: number): string {
  const a = Math.abs(x);
  const d = a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 3 : 5;
  return x.toLocaleString('en-US', { maximumFractionDigits: d });
}

function u(x: number): string {
  return `${x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} U`;
}

const VERDICT_LABEL: Record<CalcTradeVerdict, string> = {
  open: '可以开',
  resize: '减小仓位再开',
  skip: '不开',
};

export const OrderCalculatorPage = memo(function OrderCalculatorPage({
  lang,
  currentSymbol,
  currentPrice,
  onBackToWorkbench,
}: Props) {
  const isZh = lang === 'zh';
  const [form, setForm] = useState<OrderCalcState>(() => loadInitialState());
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
    } catch {
      // ignore storage quota errors
    }
  }, [form]);

  useEffect(() => {
    setCopied(false);
  }, [form]);

  const cleaned = useMemo(() => {
    const out: Record<string, string> = {};
    for (const k of FIELD_KEYS) {
      out[k] = cleanVal(form[k]);
    }
    return out;
  }, [form]);

  const result = useMemo(
    () =>
      calcTrade({
        side: form.side,
        entry: cleaned.entry,
        stop: cleaned.stop,
        tp1: cleaned.tp1,
        tp2: cleaned.tp2,
        margin: cleaned.margin,
        leverage: cleaned.leverage,
        equity: cleaned.equity,
        riskPct: cleaned.riskPct,
        tp1Pct: cleaned.tp1Pct,
        minRR: cleaned.minRR,
        feePct: cleaned.feePct,
        fundingPct: cleaned.fundingPct,
        holdDays: cleaned.holdDays,
        mmrPct: cleaned.mmrPct,
      }),
    [form.side, cleaned]
  );

  const summaryText = useMemo(() => {
    if (!result.ok) return '';
    const d = new Date();
    const p2 = (x: number) => String(x).padStart(2, '0');
    const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
    return [
      stamp,
      form.side === 'long' ? '做多' : '做空',
      `入场 ${cleaned.entry}`,
      `认错 ${cleaned.stop}`,
      `TP1 ${cleaned.tp1}`,
      cleaned.tp2 ? `TP2 ${cleaned.tp2}` : '',
      `${cleaned.margin}U × ${cleaned.leverage}倍`,
      `盈亏比 ${result.rr.toFixed(2)}`,
      `到线亏 ${u(result.loss)}`,
    ]
      .filter(Boolean)
      .join(' | ');
  }, [result, form.side, cleaned]);

  const updateField = (key: Exclude<keyof OrderCalcState, 'side'>, val: string) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleCopy = () => {
    if (!summaryText) return;
    const markOk = () => setCopied(true);
    const fallbackCopy = () => {
      const ta = document.createElement('textarea');
      ta.value = summaryText;
      document.body.appendChild(ta);
      ta.select();
      try {
        if (document.execCommand('copy')) markOk();
      } catch {
        // ignore copy errors
      }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summaryText).then(markOk, fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const applyCurrentPrice = () => {
    if (!(currentPrice > 0)) return;
    const formatted =
      currentPrice >= 1000
        ? currentPrice.toFixed(2)
        : currentPrice >= 1
          ? currentPrice.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')
          : currentPrice.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    updateField('entry', formatted);
  };

  const applySafeMargin = (maxMargin: number) => {
    const safe = Math.floor(maxMargin * 10) / 10;
    if (safe > 0) updateField('margin', String(safe));
  };

  const showTp1OnlyRow =
    cleaned.tp2 !== '' && Number(cleaned.tp1Pct === '' ? 50 : cleaned.tp1Pct) < 100;

  return (
    <div className="oc-page">
      <div className="oc-inner">
        <div className="oc-top-head">
          <div className="oc-head-left">
            <button type="button" className="btn-back-chart" onClick={onBackToWorkbench}>
              <ArrowLeft size={14} />
              <span>{isZh ? '返回主看盘' : 'Back to Chart'}</span>
            </button>
            <div className="oc-title-wrap">
              <h1>{isZh ? '开单计算器' : 'Order RR Calculator'}</h1>
              <span className="oc-subtitle">
                {isZh
                  ? 'USDT 本位永续 · 开单前盈亏比与仓位试算（rr-calc.js 原生引擎）'
                  : 'USDT-M Perp · Pre-trade RR & Sizing (rr-calc.js)'}
              </span>
            </div>
          </div>

          <div className="oc-head-right">
            {currentPrice > 0 && (
              <button
                type="button"
                className="oc-util-btn"
                onClick={applyCurrentPrice}
                title={isZh ? '点击将当前标的现价填入入场价' : 'Fill current price into Entry'}
              >
                {isZh
                  ? `填入现价 (${currentSymbol} ${px(currentPrice)})`
                  : `Use ${currentSymbol} ${px(currentPrice)}`}
              </button>
            )}
            <button
              type="button"
              className="oc-util-btn"
              onClick={() => setForm({ ...DEFAULT_STATE })}
            >
              <RotateCcw size={13} />
              <span>{isZh ? '重置示例' : 'Reset'}</span>
            </button>
          </div>
        </div>

        <div className="oc-grid">
          {/* Left: Inputs */}
          <form className="oc-card oc-form-card" onSubmit={(e) => e.preventDefault()}>
            <div className="oc-side-switch" role="group" aria-label={isZh ? '开单方向' : 'Side'}>
              <button
                type="button"
                className={`oc-side-btn long ${form.side === 'long' ? 'active' : ''}`}
                aria-pressed={form.side === 'long'}
                onClick={() => setForm((prev) => ({ ...prev, side: 'long' }))}
              >
                {isZh ? '做多' : 'Long'}
              </button>
              <button
                type="button"
                className={`oc-side-btn short ${form.side === 'short' ? 'active' : ''}`}
                aria-pressed={form.side === 'short'}
                onClick={() => setForm((prev) => ({ ...prev, side: 'short' }))}
              >
                {isZh ? '做空' : 'Short'}
              </button>
            </div>

            <div className="oc-group-title">{isZh ? '价格' : 'Prices'}</div>
            <div className="oc-field-grid">
              <label className="oc-field">
                <span>{isZh ? '入场价' : 'Entry'}</span>
                <input
                  name="entry"
                  inputMode="decimal"
                  value={form.entry}
                  onChange={(e) => updateField('entry', e.target.value)}
                  placeholder="1500"
                />
              </label>
              <label className={`oc-field ${!cleaned.stop ? 'oc-field-required' : ''}`}>
                <span>
                  {isZh ? '认错价' : 'Stop Loss'}
                  <em className="oc-req-tag">{isZh ? '必填' : 'Required'}</em>
                </span>
                <input
                  name="stop"
                  inputMode="decimal"
                  value={form.stop}
                  onChange={(e) => updateField('stop', e.target.value)}
                  placeholder={isZh ? '必填，否则不出结果' : 'Required'}
                />
              </label>
              <label className="oc-field">
                <span>TP1</span>
                <input
                  name="tp1"
                  inputMode="decimal"
                  value={form.tp1}
                  onChange={(e) => updateField('tp1', e.target.value)}
                  placeholder="1570"
                />
              </label>
              <label className="oc-field">
                <span>{isZh ? 'TP2（可不填）' : 'TP2 (optional)'}</span>
                <input
                  name="tp2"
                  inputMode="decimal"
                  value={form.tp2}
                  onChange={(e) => updateField('tp2', e.target.value)}
                  placeholder={isZh ? '留空按 TP1 全平' : 'Optional'}
                />
              </label>
            </div>

            <div className="oc-group-title">{isZh ? '仓位' : 'Sizing'}</div>
            <div className="oc-field-grid">
              <label className="oc-field">
                <span>{isZh ? '保证金 U' : 'Margin (U)'}</span>
                <input
                  name="margin"
                  inputMode="decimal"
                  value={form.margin}
                  onChange={(e) => updateField('margin', e.target.value)}
                  placeholder="100"
                />
              </label>
              <label className="oc-field">
                <span>{isZh ? '倍率' : 'Leverage'}</span>
                <input
                  name="leverage"
                  inputMode="decimal"
                  value={form.leverage}
                  onChange={(e) => updateField('leverage', e.target.value)}
                  placeholder="3"
                />
              </label>
              <label className="oc-field">
                <span>{isZh ? '账户总额 U（可不填）' : 'Account Equity (U)'}</span>
                <input
                  name="equity"
                  inputMode="decimal"
                  value={form.equity}
                  onChange={(e) => updateField('equity', e.target.value)}
                  placeholder="1000"
                />
              </label>
              <label className="oc-field">
                <span>{isZh ? '一单最多亏账户 %' : 'Max Risk %'}</span>
                <input
                  name="riskPct"
                  inputMode="decimal"
                  value={form.riskPct}
                  onChange={(e) => updateField('riskPct', e.target.value)}
                  placeholder="1"
                />
              </label>
            </div>

            <details className="oc-details">
              <summary>{isZh ? '手续费、资金费和其他设置' : 'Fees, funding & advanced'}</summary>
              <div className="oc-field-grid oc-details-grid">
                <label className="oc-field">
                  <span>{isZh ? 'TP1 平掉 %' : 'TP1 Close %'}</span>
                  <input
                    name="tp1Pct"
                    inputMode="decimal"
                    value={form.tp1Pct}
                    onChange={(e) => updateField('tp1Pct', e.target.value)}
                  />
                </label>
                <label className="oc-field">
                  <span>{isZh ? '最低盈亏比' : 'Min RR'}</span>
                  <input
                    name="minRR"
                    inputMode="decimal"
                    value={form.minRR}
                    onChange={(e) => updateField('minRR', e.target.value)}
                  />
                </label>
                <label className="oc-field">
                  <span>{isZh ? '单边手续费 %' : 'Fee % / side'}</span>
                  <input
                    name="feePct"
                    inputMode="decimal"
                    value={form.feePct}
                    onChange={(e) => updateField('feePct', e.target.value)}
                  />
                </label>
                <label className="oc-field">
                  <span>{isZh ? '资金费率 %（每 8 小时）' : 'Funding % / 8h'}</span>
                  <input
                    name="fundingPct"
                    inputMode="text"
                    value={form.fundingPct}
                    onChange={(e) => updateField('fundingPct', e.target.value)}
                  />
                </label>
                <label className="oc-field">
                  <span>{isZh ? '预计拿几天' : 'Hold Days'}</span>
                  <input
                    name="holdDays"
                    inputMode="decimal"
                    value={form.holdDays}
                    onChange={(e) => updateField('holdDays', e.target.value)}
                  />
                </label>
                <label className="oc-field">
                  <span>{isZh ? '维持保证金率 %' : 'MMR %'}</span>
                  <input
                    name="mmrPct"
                    inputMode="decimal"
                    value={form.mmrPct}
                    onChange={(e) => updateField('mmrPct', e.target.value)}
                  />
                </label>
              </div>
            </details>
          </form>

          {/* Right: Output */}
          <section className="oc-card oc-result-card" aria-live="polite">
            {!result.ok ? (
              <div className="oc-empty-state">
                <div className="oc-verdict-row">
                  <span className="oc-verdict-badge invalid">
                    {isZh ? '待补充' : 'Incomplete'}
                  </span>
                  <h2 className="oc-verdict-title">{isZh ? '还不能算' : 'Cannot calculate yet'}</h2>
                </div>
                <p className="oc-why">{result.errors.join('；')}</p>
              </div>
            ) : (
              <>
                <div className="oc-verdict-row">
                  <span className={`oc-verdict-badge ${result.verdict}`}>
                    {VERDICT_LABEL[result.verdict]}
                  </span>
                  <h2 className={`oc-verdict-title ${result.verdict}`}>
                    {VERDICT_LABEL[result.verdict]}
                  </h2>
                </div>
                <p className="oc-why">
                  {result.reasons.join('；') || '盈亏比和仓位都在你的规则内'}
                </p>

                <div className="oc-rr-hero">
                  <b className={`oc-rr-num ${result.verdict}`}>{result.rr.toFixed(2)}</b>
                  <span className="oc-rr-label">盈亏比，已扣手续费和资金费</span>
                </div>

                <dl className="oc-dl">
                  <div className="oc-dl-row">
                    <dt>到认错价，亏</dt>
                    <dd className="oc-val-skip">
                      −{u(result.loss)}
                      {result.lossPctOfEquity !== null
                        ? `（账户 ${result.lossPctOfEquity.toFixed(2)}%）`
                        : ''}
                    </dd>
                  </div>
                  <div className="oc-dl-row">
                    <dt>全部止盈，赚</dt>
                    <dd className={result.win < 0 ? 'oc-val-skip' : 'oc-val-open'}>
                      {result.win < 0 ? '−' : '+'}
                      {u(Math.abs(result.win))}
                    </dd>
                  </div>
                  {showTp1OnlyRow && (
                    <div className="oc-dl-row">
                      <dt>只到 TP1，剩下保本出</dt>
                      <dd>
                        {result.winTp1Only < 0 ? '−' : '+'}
                        {u(Math.abs(result.winTp1Only))}
                      </dd>
                    </div>
                  )}
                  <div className="oc-dl-row">
                    <dt>打平需要的胜率</dt>
                    <dd>{result.breakevenWinRate.toFixed(0)}%</dd>
                  </div>
                  {result.maxMargin !== null && (
                    <div className="oc-dl-row">
                      <dt>保证金最多放</dt>
                      <dd className="oc-margin-dd">
                        <strong>{u(result.maxMargin)}</strong>
                        {result.verdict === 'resize' && result.maxMargin > 0 && (
                          <button
                            type="button"
                            className="oc-apply-btn"
                            onClick={() => applySafeMargin(result.maxMargin!)}
                          >
                            套用
                          </button>
                        )}
                      </dd>
                    </div>
                  )}
                  <div className="oc-dl-row">
                    <dt>{form.side === 'long' ? '入场价最高到' : '入场价最低到'}</dt>
                    <dd>{px(result.entryLimit)}</dd>
                  </div>
                  <div className="oc-dl-row">
                    <dt>名义仓位</dt>
                    <dd>
                      {u(result.notional)}，
                      {result.qty.toLocaleString('en-US', { maximumSignificantDigits: 5 })} 个
                    </dd>
                  </div>
                  <div className="oc-dl-row">
                    <dt>大概的爆仓价（逐仓）</dt>
                    <dd className={result.liqBeforeStop ? 'oc-val-skip' : ''}>
                      {result.liqPrice ? px(result.liqPrice) : '基本不会爆'}
                      {result.liqBeforeStop && (
                        <span className="oc-liq-warn">先于认错价爆仓</span>
                      )}
                    </dd>
                  </div>
                </dl>

                <button type="button" className="oc-copy-btn" onClick={handleCopy}>
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copied ? '已复制' : '复制开单记录'}</span>
                </button>
              </>
            )}

            <div className="oc-footer-note">
              仅做开单前盈亏比与仓位试算，不连接任何下单接口
            </div>
          </section>
        </div>
      </div>
    </div>
  );
});
