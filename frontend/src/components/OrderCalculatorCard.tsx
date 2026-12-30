import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import type { LangType, TradePlan } from '../types';
import type { CalcPickField } from './ChartPanel';
import { calcTrade } from '../utils/rrCalc';
import {
  buildCleanedInput,
  buildOrderSummaryText,
  copyTextWithFallback,
  fmtCalcPx,
  fmtCalcU,
  formatEditablePrice,
  loadOrderCalcState,
  ORDER_CALC_DEFAULT,
  saveOrderCalcState,
  VERDICT_LABEL,
  type OrderCalcFieldKey,
  type OrderCalcState,
} from '../utils/orderCalcShared';
import './OrderCalculatorCard.css';

interface Props {
  symbol: string;
  currentPrice: number;
  bullPlan?: TradePlan | null;
  bearPlan?: TradePlan | null;
  lang: LangType;
  activePickField?: CalcPickField | null;
  onSelectPickField?: (field: CalcPickField | null) => void;
  pickedPriceEvent?: { field: CalcPickField; price: number; seq: number } | null;
}

const PICK_FIELD_LABELS: Record<CalcPickField, { zh: string; en: string }> = {
  entry: { zh: '入场价', en: 'Entry' },
  stop: { zh: '认错价', en: 'Stop' },
  tp1: { zh: 'TP1', en: 'TP1' },
  tp2: { zh: 'TP2', en: 'TP2' },
};

export const OrderCalculatorCard = memo(function OrderCalculatorCard({
  symbol,
  currentPrice,
  bullPlan,
  bearPlan,
  lang,
  activePickField = null,
  onSelectPickField,
  pickedPriceEvent = null,
}: Props) {
  const isZh = lang === 'zh';
  const [form, setForm] = useState<OrderCalcState>(() => loadOrderCalcState());
  const [copied, setCopied] = useState(false);
  const [justFilledField, setJustFilledField] = useState<CalcPickField | null>(null);
  const lastPickedSeqRef = useRef<number>(0);

  useEffect(() => {
    saveOrderCalcState(form);
  }, [form]);

  useEffect(() => {
    setCopied(false);
  }, [form]);

  useEffect(() => {
    if (!pickedPriceEvent || pickedPriceEvent.seq === lastPickedSeqRef.current) return;
    lastPickedSeqRef.current = pickedPriceEvent.seq;
    const nextVal = formatEditablePrice(pickedPriceEvent.price);
    if (!nextVal) return;
    setForm((prev) => ({ ...prev, [pickedPriceEvent.field]: nextVal }));
    setJustFilledField(pickedPriceEvent.field);
    const timer = window.setTimeout(() => {
      setJustFilledField((cur) => (cur === pickedPriceEvent.field ? null : cur));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [pickedPriceEvent]);

  const cleaned = useMemo(() => buildCleanedInput(form), [form]);

  const result = useMemo(
    () =>
      calcTrade({
        side: form.side,
        ...cleaned,
      }),
    [form.side, cleaned]
  );

  const activePlan = form.side === 'long' ? bullPlan : bearPlan;
  const canFillPlan = !!(activePlan && activePlan.stop_loss > 0 && activePlan.t1 > 0);

  const summaryText = useMemo(
    () => (result.ok ? buildOrderSummaryText(form.side, cleaned, result) : ''),
    [result, form.side, cleaned]
  );

  const updateField = (key: OrderCalcFieldKey, val: string) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const applyCurrentPrice = () => {
    const formatted = formatEditablePrice(currentPrice);
    if (formatted) updateField('entry', formatted);
  };

  const applyChartPlan = () => {
    if (!activePlan || !(activePlan.stop_loss > 0) || !(activePlan.t1 > 0)) return;
    const isLong = form.side === 'long';
    const curValid =
      currentPrice > 0 &&
      (isLong
        ? currentPrice > activePlan.stop_loss && currentPrice < activePlan.t1
        : currentPrice < activePlan.stop_loss && currentPrice > activePlan.t1);
    const midEntry =
      activePlan.entry_low > 0 && activePlan.entry_high > 0
        ? (activePlan.entry_low + activePlan.entry_high) / 2
        : 0;
    const nextEntry = curValid ? currentPrice : midEntry;
    setForm((prev) => ({
      ...prev,
      entry: nextEntry > 0 ? formatEditablePrice(nextEntry) : prev.entry,
      stop: formatEditablePrice(activePlan.stop_loss),
      tp1: formatEditablePrice(activePlan.t1),
      tp2: activePlan.t2 > 0 ? formatEditablePrice(activePlan.t2) : '',
    }));
  };

  const applySafeMargin = (maxMargin: number) => {
    const safe = Math.floor(maxMargin * 10) / 10;
    if (safe > 0) updateField('margin', String(safe));
  };

  const showTp1OnlyRow =
    cleaned.tp2 !== '' && Number(cleaned.tp1Pct === '' ? 50 : cleaned.tp1Pct) < 100;

  return (
    <div className="panel-card occ-card">
      <div className="occ-head">
        <div className="occ-head-title">
          <span>{isZh ? '开单计算器' : 'Order Calc'}</span>
          <em className="occ-sym-pill">{symbol}</em>
        </div>
        <div className="occ-head-actions">
          {currentPrice > 0 && (
            <button
              type="button"
              className="occ-mini-btn"
              onClick={applyCurrentPrice}
              title={isZh ? '将当前现价填入入场价' : 'Fill current price into entry'}
            >
              {isZh ? '填现价' : 'Spot'}
            </button>
          )}
          {canFillPlan && (
            <button
              type="button"
              className="occ-mini-btn accent"
              onClick={applyChartPlan}
              title={isZh ? '带入当前方向图上止损/目标位到输入框' : 'Fill chart plan levels'}
            >
              {isZh ? '带入图上价' : 'Plan'}
            </button>
          )}
        </div>
      </div>

      <div className="occ-side-switch" role="group" aria-label={isZh ? '开单方向' : 'Side'}>
        <button
          type="button"
          className={`occ-side-btn long ${form.side === 'long' ? 'active' : ''}`}
          aria-pressed={form.side === 'long'}
          onClick={() => setForm((prev) => ({ ...prev, side: 'long' }))}
        >
          {isZh ? '做多' : 'Long'}
        </button>
        <button
          type="button"
          className={`occ-side-btn short ${form.side === 'short' ? 'active' : ''}`}
          aria-pressed={form.side === 'short'}
          onClick={() => setForm((prev) => ({ ...prev, side: 'short' }))}
        >
          {isZh ? '做空' : 'Short'}
        </button>
      </div>

      <div className="occ-grid">
        <label
          className={`occ-field${activePickField === 'entry' ? ' picking' : ''}${justFilledField === 'entry' ? ' just-filled' : ''}`}
        >
          <span>
            {isZh ? '入场价' : 'Entry'}
            {activePickField === 'entry' && (
              <button
                type="button"
                className="occ-pick-pill"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectPickField?.(null);
                }}
              >
                🎯点轴
              </button>
            )}
          </span>
          <input
            name="occ_entry"
            inputMode="decimal"
            value={form.entry}
            onFocus={() => onSelectPickField?.('entry')}
            onChange={(e) => updateField('entry', e.target.value)}
            placeholder="1500"
          />
        </label>
        <label
          className={`occ-field ${!cleaned.stop ? 'req-missing' : ''}${activePickField === 'stop' ? ' picking' : ''}${justFilledField === 'stop' ? ' just-filled' : ''}`}
        >
          <span>
            {isZh ? '认错价' : 'Stop'}
            <em className="occ-req">{isZh ? '必填' : '*'}</em>
            {activePickField === 'stop' && (
              <button
                type="button"
                className="occ-pick-pill"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectPickField?.(null);
                }}
              >
                🎯点轴
              </button>
            )}
          </span>
          <input
            name="occ_stop"
            inputMode="decimal"
            value={form.stop}
            onFocus={() => onSelectPickField?.('stop')}
            onChange={(e) => updateField('stop', e.target.value)}
            placeholder={isZh ? '必填' : 'Required'}
          />
        </label>
        <label
          className={`occ-field${activePickField === 'tp1' ? ' picking' : ''}${justFilledField === 'tp1' ? ' just-filled' : ''}`}
        >
          <span>
            TP1
            {activePickField === 'tp1' && (
              <button
                type="button"
                className="occ-pick-pill"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectPickField?.(null);
                }}
              >
                🎯点轴
              </button>
            )}
          </span>
          <input
            name="occ_tp1"
            inputMode="decimal"
            value={form.tp1}
            onFocus={() => onSelectPickField?.('tp1')}
            onChange={(e) => updateField('tp1', e.target.value)}
            placeholder="1570"
          />
        </label>
        <label
          className={`occ-field${activePickField === 'tp2' ? ' picking' : ''}${justFilledField === 'tp2' ? ' just-filled' : ''}`}
        >
          <span>
            {isZh ? 'TP2 (可空)' : 'TP2 (opt)'}
            {activePickField === 'tp2' && (
              <button
                type="button"
                className="occ-pick-pill"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectPickField?.(null);
                }}
              >
                🎯点轴
              </button>
            )}
          </span>
          <input
            name="occ_tp2"
            inputMode="decimal"
            value={form.tp2}
            onFocus={() => onSelectPickField?.('tp2')}
            onChange={(e) => updateField('tp2', e.target.value)}
            placeholder={isZh ? '可留空' : 'Optional'}
          />
        </label>
        <label className="occ-field">
          <span>{isZh ? '保证金 U' : 'Margin U'}</span>
          <input
            name="occ_margin"
            inputMode="decimal"
            value={form.margin}
            onFocus={() => onSelectPickField?.(null)}
            onChange={(e) => updateField('margin', e.target.value)}
            placeholder="100"
          />
        </label>
        <label className="occ-field">
          <span>{isZh ? '倍率' : 'Leverage'}</span>
          <input
            name="occ_leverage"
            inputMode="decimal"
            value={form.leverage}
            onFocus={() => onSelectPickField?.(null)}
            onChange={(e) => updateField('leverage', e.target.value)}
            placeholder="3"
          />
        </label>
        <label className="occ-field">
          <span>{isZh ? '账户总额 U' : 'Equity U'}</span>
          <input
            name="occ_equity"
            inputMode="decimal"
            value={form.equity}
            onFocus={() => onSelectPickField?.(null)}
            onChange={(e) => updateField('equity', e.target.value)}
            placeholder="1000"
          />
        </label>
        <label className="occ-field">
          <span>{isZh ? '最多亏 %' : 'Risk %'}</span>
          <input
            name="occ_riskPct"
            inputMode="decimal"
            value={form.riskPct}
            onFocus={() => onSelectPickField?.(null)}
            onChange={(e) => updateField('riskPct', e.target.value)}
            placeholder="1"
          />
        </label>
      </div>

      {activePickField && (
        <div className="occ-pick-hint">
          {isZh
            ? `已选中「${PICK_FIELD_LABELS[activePickField].zh}」：直接点盘面右侧价格轴或 K 线即可填入（ESC 取消）`
            : `Selected ${PICK_FIELD_LABELS[activePickField].en}: click right axis or chart to fill (ESC to cancel)`}
        </div>
      )}

      <details className="occ-details">
        <summary>{isZh ? '费率与其他设置' : 'Fees & settings'}</summary>
        <div className="occ-grid occ-details-grid">
          <label className="occ-field">
            <span>{isZh ? 'TP1平%' : 'TP1%'}</span>
            <input
              name="occ_tp1Pct"
              inputMode="decimal"
              value={form.tp1Pct}
              onChange={(e) => updateField('tp1Pct', e.target.value)}
            />
          </label>
          <label className="occ-field">
            <span>{isZh ? '最低RR' : 'Min RR'}</span>
            <input
              name="occ_minRR"
              inputMode="decimal"
              value={form.minRR}
              onChange={(e) => updateField('minRR', e.target.value)}
            />
          </label>
          <label className="occ-field">
            <span>{isZh ? '手续费%' : 'Fee%'}</span>
            <input
              name="occ_feePct"
              inputMode="decimal"
              value={form.feePct}
              onChange={(e) => updateField('feePct', e.target.value)}
            />
          </label>
          <label className="occ-field">
            <span>{isZh ? '资金费% (8h)' : 'Fund% 8h'}</span>
            <input
              name="occ_fundingPct"
              inputMode="text"
              value={form.fundingPct}
              onChange={(e) => updateField('fundingPct', e.target.value)}
            />
          </label>
          <label className="occ-field">
            <span>{isZh ? '拿几天' : 'Days'}</span>
            <input
              name="occ_holdDays"
              inputMode="decimal"
              value={form.holdDays}
              onChange={(e) => updateField('holdDays', e.target.value)}
            />
          </label>
          <label className="occ-field">
            <span>{isZh ? '维持率%' : 'MMR%'}</span>
            <input
              name="occ_mmrPct"
              inputMode="decimal"
              value={form.mmrPct}
              onChange={(e) => updateField('mmrPct', e.target.value)}
            />
          </label>
        </div>
        <button
          type="button"
          className="occ-reset-btn"
          onClick={() => setForm({ ...ORDER_CALC_DEFAULT })}
        >
          <RotateCcw size={11} />
          <span>{isZh ? '重置示例' : 'Reset'}</span>
        </button>
      </details>

      <div className="occ-output" aria-live="polite">
        {!result.ok ? (
          <div className="occ-invalid-box">
            <b>{isZh ? '还不能算' : 'Incomplete'}</b>
            <span>{result.errors.join('；')}</span>
          </div>
        ) : (
          <>
            <div className={`occ-verdict-banner ${result.verdict}`}>
              <div className="occ-vb-left">
                <span className={`occ-verdict-tag ${result.verdict}`}>
                  {VERDICT_LABEL[result.verdict]}
                </span>
                <span className="occ-vb-why">
                  {result.reasons.join('；') || '盈亏比和仓位都在规则内'}
                </span>
              </div>
              <div className="occ-vb-right">
                <strong className={`occ-rr-big ${result.verdict}`}>
                  {result.rr.toFixed(2)}
                </strong>
                <small>{isZh ? '盈亏比' : 'RR'}</small>
              </div>
            </div>

            <div className="occ-metrics">
              <div className="occ-metric">
                <span className="occ-m-lbl">{isZh ? '到线亏' : 'Loss'}</span>
                <b className="occ-m-val skip">−{fmtCalcU(result.loss)}</b>
                {result.lossPctOfEquity !== null && (
                  <small className="occ-m-sub">账户 {result.lossPctOfEquity.toFixed(2)}%</small>
                )}
              </div>
              <div className="occ-metric">
                <span className="occ-m-lbl">{isZh ? '止盈赚' : 'Win'}</span>
                <b className={`occ-m-val ${result.win < 0 ? 'skip' : 'open'}`}>
                  {result.win < 0 ? '−' : '+'}
                  {fmtCalcU(Math.abs(result.win))}
                </b>
                {showTp1OnlyRow && (
                  <small className="occ-m-sub">
                    只到TP1 {result.winTp1Only < 0 ? '−' : '+'}
                    {fmtCalcU(Math.abs(result.winTp1Only))}
                  </small>
                )}
              </div>
              <div className="occ-metric">
                <span className="occ-m-lbl">{isZh ? '保证金最多' : 'Max Margin'}</span>
                <div className="occ-m-inline">
                  <b className="occ-m-val">
                    {result.maxMargin !== null ? fmtCalcU(result.maxMargin) : '未填总额'}
                  </b>
                  {result.verdict === 'resize' && result.maxMargin !== null && result.maxMargin > 0 && (
                    <button
                      type="button"
                      className="occ-apply-btn"
                      onClick={() => applySafeMargin(result.maxMargin!)}
                    >
                      套用
                    </button>
                  )}
                </div>
              </div>
              <div className="occ-metric">
                <span className="occ-m-lbl">{isZh ? '估算爆仓价' : 'Est. Liq'}</span>
                <b className={`occ-m-val ${result.liqBeforeStop ? 'skip' : ''}`}>
                  {result.liqPrice ? fmtCalcPx(result.liqPrice) : '基本不会爆'}
                </b>
                {result.liqBeforeStop && <small className="occ-liq-tag">先爆仓</small>}
              </div>
            </div>

            <div className="occ-meta-row">
              <span>
                {form.side === 'long' ? '入场最高' : '入场最低'} {fmtCalcPx(result.entryLimit)}
              </span>
              <span>打平胜率 {result.breakevenWinRate.toFixed(0)}%</span>
              <span>名义 {fmtCalcU(result.notional)}</span>
            </div>

            <button
              type="button"
              className="occ-copy-btn"
              onClick={() => copyTextWithFallback(summaryText, () => setCopied(true))}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              <span>{copied ? '已复制' : '复制开单记录'}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
});
