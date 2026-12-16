import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, LineChart } from 'lucide-react';
import type { LangType, MaBacktestResult, MarketType } from '../types';

interface Props {
  backtest?: MaBacktestResult | null;
  interval: string;
  market: MarketType;
  symbol: string;
  lang: LangType;
}

function fmtYm(ts: number): string {
  if (!ts) return '-';
  const d = new Date(ts * 1000);
  const yy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yy}-${mm}`;
}

function fmtYmd(ts: number): string {
  if (!ts) return '-';
  const d = new Date(ts * 1000);
  const yy = String(d.getFullYear()).slice(2);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}/${mm}/${dd}`;
}

function fmtPx(p: number): string {
  if (!p) return '-';
  if (p >= 1000) return p.toLocaleString('en-US', { maximumFractionDigits: 1 });
  if (p >= 10) return p.toFixed(2);
  if (p >= 0.1) return p.toFixed(4);
  return p.toFixed(5);
}

function fmtPct(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export const MaBacktestCard: React.FC<Props> = ({ backtest, interval, symbol, lang }) => {
  const [mode, setMode] = useState<'long_only' | 'long_short'>('long_only');
  const [expanded, setExpanded] = useState(false);
  const isZh = lang === 'zh';

  const res = backtest ? (mode === 'long_only' ? backtest.long_only : backtest.long_short) : null;

  const svgGeom = useMemo(() => {
    if (!res || res.equity_curve.length < 2) return null;
    const pts = res.equity_curve;
    const w = 280;
    const h = 68;
    const padX = 4;
    const padY = 6;
    let minV = 1.0;
    let maxV = 1.0;
    for (const p of pts) {
      if (p.strat < minV) minV = p.strat;
      if (p.strat > maxV) maxV = p.strat;
      if (p.bh < minV) minV = p.bh;
      if (p.bh > maxV) maxV = p.bh;
    }
    const span = Math.max(0.08, maxV - minV);
    const xOf = (idx: number) => padX + (idx / Math.max(1, pts.length - 1)) * (w - padX * 2);
    const yOf = (val: number) => h - padY - ((val - minV) / span) * (h - padY * 2);

    const stratPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.strat).toFixed(1)}`)
      .join(' ');
    const bhPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.bh).toFixed(1)}`)
      .join(' ');
    const baseY = yOf(1.0);
    const lastPt = pts[pts.length - 1];
    return {
      w,
      h,
      stratPath,
      bhPath,
      baseY: Math.max(padY, Math.min(h - padY, baseY)),
      stratMult: lastPt.strat,
      bhMult: lastPt.bh,
    };
  }, [res]);

  if (interval !== '1w' && interval !== '1d') {
    return null;
  }

  if (!backtest || !res) {
    if (interval !== '1w') return null;
    const isCryptoGold = symbol.toUpperCase().startsWith('XAU');
    return (
      <div className="panel-card bt-card">
        <div className="card-header">
          <span className="bt-title-wrap">
            <LineChart size={13} className="bt-ico" />
            <span>{isZh ? '周线 5年双均线回测' : '5Y Weekly Dual-MA Backtest'}</span>
          </span>
          <span className="tag-pill">1W</span>
        </div>
        <div className="overview-summary">
          {isZh
            ? isCryptoGold
              ? `${symbol} 上线不足 1 年，暂无 5 年周线数据；看黄金 5 年长线回测请切到纽约黄金 GC=F 或 GLD。`
              : `${symbol} 历史周线少于 25 根，暂无法回测近 5 年双均线收益。`
            : `${symbol} has insufficient weekly history (< 25 bars) for a 5Y Dual-MA backtest.`}
        </div>
      </div>
    );
  }

  const tfName = backtest.interval === '1w' ? (isZh ? '周线' : '1W') : isZh ? '日线' : '1D';
  const unitName = backtest.interval === '1w' ? (isZh ? '周' : 'w') : isZh ? '日' : 'd';
  const excess = res.total_return_pct - backtest.bh_return_pct;
  const stratPos = res.total_return_pct >= 0;
  const bhPos = backtest.bh_return_pct >= 0;
  const excessPos = excess >= 0;
  const isCryptoGold = symbol.toUpperCase().startsWith('XAU');

  return (
    <div className="panel-card bt-card">
      <div className="card-header">
        <span className="bt-title-wrap">
          <LineChart size={13} className="bt-ico" />
          <span>{isZh ? `${tfName} 5年双均线回测` : `5Y ${tfName} Dual-MA Backtest`}</span>
        </span>
        <span className="bt-ma-pill">{backtest.ma_label}</span>
      </div>

      <div className="bt-meta-line">
        <span>
          {fmtYm(backtest.start_time)} ~ {fmtYm(backtest.end_time)} · {backtest.bars_tested}
          {unitName} ({backtest.years_covered.toFixed(1)}
          {isZh ? '年' : 'y'})
        </span>
        <span>
          {isZh ? `次${unitName}开盘成交·费${backtest.fee_bps}bps` : `Next-open · ${backtest.fee_bps}bps`}
        </span>
      </div>

      {backtest.insufficient_5y && (
        <div className="bt-warn-pill">
          {isZh
            ? `⚠ 上市仅 ${backtest.years_covered.toFixed(1)} 年（不足 5 年）${isCryptoGold ? ' · 黄金5年看 GC=F / GLD' : ''}`
            : `⚠ History covers ${backtest.years_covered.toFixed(1)}y (< 5y)`}
        </div>
      )}

      <div className="bt-mode-tabs" role="tablist">
        <button
          type="button"
          className={`bt-mode-btn ${mode === 'long_only' ? 'active' : ''}`}
          onClick={() => setMode('long_only')}
        >
          {isZh ? '现货多/空仓避险' : 'Long / Cash'}
        </button>
        <button
          type="button"
          className={`bt-mode-btn ${mode === 'long_short' ? 'active' : ''}`}
          onClick={() => setMode('long_short')}
        >
          {isZh ? '1x 多空双做' : 'Long & Short (1x)'}
        </button>
      </div>

      <div className="bt-hero">
        <div className="bt-hero-left">
          <div className={`bt-ret-num ${stratPos ? 'bull' : 'bear'}`}>{fmtPct(res.total_return_pct)}</div>
          <div className="bt-ret-sub">
            {isZh ? '策略总收益 · 年化 ' : 'Total · CAGR '}
            <b className={res.cagr_pct >= 0 ? 'bull' : 'bear'}>{fmtPct(res.cagr_pct)}</b>
          </div>
        </div>
        <div className="bt-hero-right">
          <div className="bt-bh-row">
            <span>{isZh ? '买入持有 ' : 'Buy&Hold '}</span>
            <b className={bhPos ? 'bull' : 'bear'}>{fmtPct(backtest.bh_return_pct)}</b>
          </div>
          <div className={`bt-excess-pill ${excessPos ? 'bull' : 'bear'}`}>
            {isZh ? '超额 ' : 'Alpha '}
            {fmtPct(excess)}
          </div>
        </div>
      </div>

      <div className="bt-dd-strip">
        <span>
          {isZh ? '策略最大回撤 ' : 'Max DD '}
          <b className="bear">{res.max_drawdown_pct.toFixed(1)}%</b>
        </span>
        <span>
          {isZh ? '死拿持有回撤 ' : 'B&H DD '}
          <b>{backtest.bh_max_drawdown_pct.toFixed(1)}%</b>
        </span>
      </div>

      {svgGeom && (
        <div className="bt-svg-wrap">
          <div className="bt-svg-legend">
            <span className="bt-leg-strat">
              ● {isZh ? '均线策略' : 'Strategy'} {svgGeom.stratMult.toFixed(2)}x
            </span>
            <span className="bt-leg-bh">
              ┄ {isZh ? '买入持有' : 'Buy&Hold'} {svgGeom.bhMult.toFixed(2)}x
            </span>
          </div>
          <svg
            viewBox={`0 0 ${svgGeom.w} ${svgGeom.h}`}
            className="bt-svg"
            preserveAspectRatio="none"
            aria-label="5Y Equity Curve"
          >
            <line
              x1={4}
              y1={svgGeom.baseY}
              x2={svgGeom.w - 4}
              y2={svgGeom.baseY}
              stroke="#D8D1C3"
              strokeWidth="1"
              strokeDasharray="2 3"
            />
            <path d={svgGeom.bhPath} fill="none" stroke="#8C867A" strokeWidth="1.35" strokeDasharray="3 3" />
            <path d={svgGeom.stratPath} fill="none" stroke="#D95000" strokeWidth="2.1" />
          </svg>
        </div>
      )}

      <div className="bt-kpi-grid">
        <div className="bt-kpi-box">
          <span>{isZh ? '胜率' : 'Win%'}</span>
          <b>{res.win_rate_pct.toFixed(0)}%</b>
        </div>
        <div className="bt-kpi-box">
          <span>{isZh ? '盈亏比' : 'PF'}</span>
          <b>{res.profit_factor >= 99 ? '∞' : res.profit_factor.toFixed(2)}</b>
        </div>
        <div className="bt-kpi-box">
          <span>{isZh ? '笔数' : 'Trades'}</span>
          <b>{res.trade_count}</b>
        </div>
        <div className="bt-kpi-box">
          <span>{isZh ? '持仓率' : 'Expo'}</span>
          <b>{res.exposure_pct.toFixed(0)}%</b>
        </div>
      </div>

      <div className="bt-foot-row">
        <span className="bt-cur-sig">
          {isZh ? '当前信号：' : 'Now: '}
          <b className={backtest.current_signal === 'long' ? 'bull' : 'bear'}>
            {backtest.current_signal === 'long'
              ? isZh
                ? '多头持仓中'
                : 'Long Active'
              : mode === 'long_only'
              ? isZh
                ? '空仓持现金'
                : 'Flat / Cash'
              : isZh
              ? '空头持仓中'
              : 'Short Active'}
          </b>
        </span>
        {res.trades.length > 0 && (
          <button
            type="button"
            className="sc-expand-btn"
            onClick={() => setExpanded((v) => !v)}
          >
            <span>{isZh ? (expanded ? '收起明细' : `交易明细(${res.trades.length})`) : expanded ? 'Hide' : `Trades(${res.trades.length})`}</span>
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        )}
      </div>

      {expanded && res.trades.length > 0 && (
        <div className="bt-trades-table">
          <div className="bt-tr head">
            <span>{isZh ? '区间' : 'Period'}</span>
            <span>{isZh ? '方向' : 'Side'}</span>
            <span>{isZh ? '成交价' : 'Px'}</span>
            <span>{isZh ? '盈亏' : 'PnL'}</span>
          </div>
          {res.trades.slice().reverse().map((tr, i) => (
            <div key={`btr-${tr.entry_time}-${i}`} className="bt-tr">
              <span className="bt-td-period">
                {fmtYmd(tr.entry_time)}→{tr.is_open ? (isZh ? '今' : 'Now') : fmtYmd(tr.exit_time)}
              </span>
              <span className={tr.side === 'long' ? 'bull' : 'bear'}>
                {tr.side === 'long' ? (isZh ? '多' : 'L') : isZh ? '空' : 'S'}
                {tr.is_open && <em className="bt-open-tag">{isZh ? '持' : 'O'}</em>}
              </span>
              <span className="bt-td-px">
                {fmtPx(tr.entry_price)}→{fmtPx(tr.exit_price)}
              </span>
              <span className={tr.ret_pct >= 0 ? 'bull' : 'bear'}>{fmtPct(tr.ret_pct)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
