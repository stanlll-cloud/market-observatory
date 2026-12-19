import React, { useMemo, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import type { DerivativesFlowResponse, LangType } from '../types';

interface Props {
  data: DerivativesFlowResponse | null;
  loading: boolean;
  lang: LangType;
  onRefresh: () => void;
}

function fmtUsd(v?: number): string {
  if (!v || !Number.isFinite(v)) return '$0';
  if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${Math.round(v)}`;
}

function fmtTimeShort(ts: number): string {
  if (!ts) return '-';
  const d = new Date(ts * 1000);
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mi}`;
}

export const DerivativesFlowCard: React.FC<Props> = ({ data, loading, lang, onRefresh }) => {
  const isZh = lang === 'zh';
  const [liqWin, setLiqWin] = useState<'15m' | '1h' | '4h' | '24h'>('1h');
  const [showRecent, setShowRecent] = useState<boolean>(false);

  const oiSvg = useMemo(() => {
    const pts = data?.oi?.series?.slice(-24) || [];
    if (pts.length < 3) return null;
    const w = 280;
    const h = 58;
    const padX = 4;
    const padY = 5;
    let minOi = Infinity;
    let maxOi = -Infinity;
    let minPx = Infinity;
    let maxPx = -Infinity;
    for (const p of pts) {
      if (p.oi_usd < minOi) minOi = p.oi_usd;
      if (p.oi_usd > maxOi) maxOi = p.oi_usd;
      if (p.price < minPx) minPx = p.price;
      if (p.price > maxPx) maxPx = p.price;
    }
    const oiSpan = Math.max(1, maxOi - minOi);
    const pxSpan = Math.max(1e-9, maxPx - minPx);
    const xOf = (i: number) => padX + (i / (pts.length - 1)) * (w - padX * 2);
    const yOi = (v: number) => h - padY - ((v - minOi) / oiSpan) * (h - padY * 2);
    const yPx = (v: number) => h - padY - ((v - minPx) / pxSpan) * (h - padY * 2);
    return {
      w,
      h,
      oiPath: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOi(p.oi_usd).toFixed(1)}`).join(' '),
      pxPath: pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yPx(p.price).toFixed(1)}`).join(' '),
    };
  }, [data?.oi?.series]);

  if (loading && !data) {
    return (
      <div className="panel-card df-card">
        <div className="card-header">
          <span>{isZh ? '合约仓位流 · 挤空透视' : 'Derivatives Flow'}</span>
          <span className="card-sub">{isZh ? '加载中...' : 'Loading...'}</span>
        </div>
      </div>
    );
  }

  if (!data) return null;

  if (!data.supported) {
    return (
      <div className="panel-card df-card">
        <div className="card-header">
          <span>{isZh ? '合约仓位流 · 挤空透视' : 'Derivatives Flow'}</span>
          <span className="tag-pill">{data.symbol}</span>
        </div>
        <div className="overview-summary">{isZh ? data.reason_zh : data.reason_en}</div>
      </div>
    );
  }

  const oi = data.oi!;
  const fund = data.funding!;
  const ls = data.long_short!;
  const liq = data.liquidations!;
  const bkt = liq.buckets?.[liqWin] || { short_usd: 0, long_usd: 0, short_count: 0, long_count: 0 };
  const totalLiq = bkt.short_usd + bkt.long_usd;
  const shortLiqPct = totalLiq > 0 ? Math.round((bkt.short_usd / totalLiq) * 100) : 50;
  const uptimeMin = Math.max(0, Math.floor((liq.uptime_sec || 0) / 60));

  const maxAbsFund = Math.max(
    0.0001,
    ...(fund.history || []).map((f) => Math.abs(f.rate_pct)),
    Math.abs(fund.current_rate_pct)
  );

  return (
    <div className="panel-card df-card">
      <div className="card-header">
        <span className="df-title-wrap">
          <Activity size={13} className="df-ico" />
          <span>{isZh ? '合约仓位流 · 挤空透视' : 'Derivatives · Squeeze'}</span>
        </span>
        <div className="hl-head-right">
          <span className={`df-ws-pill ${liq.ws_connected ? 'live' : 'off'}`} title="!forceOrder@arr WebSocket">
            <i />
            {liq.ws_connected ? (isZh ? '实时流' : 'WS') : isZh ? '重连中' : 'Sync'}
          </span>
          <button
            type="button"
            className={`hl-icon-btn ${loading ? 'spinning' : ''}`}
            onClick={onRefresh}
            title={isZh ? '刷新仓位流' : 'Refresh Derivatives'}
          >
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      <div className={`df-verdict ${data.verdict_kind || 'neutral'}`}>
        <div className="df-verdict-title">{isZh ? data.verdict_zh : data.verdict_en}</div>
      </div>

      {/* 1. OI vs Price */}
      <div className="df-sec">
        <div className="df-sec-head">
          <span>{isZh ? '① 持仓量 (OI)' : '① Open Interest'}</span>
          <span className={`df-tag ${oi.regime}`}>{isZh ? oi.label_zh : oi.label_en}</span>
        </div>
        <div className="df-oi-metrics">
          <span>
            OI <b>{fmtUsd(oi.oi_usd)}</b>
          </span>
          <span>
            4K OI{' '}
            <b className={oi.oi_chg_4_pct >= 0 ? 'bull' : 'bear'}>
              {oi.oi_chg_4_pct >= 0 ? '+' : ''}
              {oi.oi_chg_4_pct.toFixed(2)}%
            </b>
          </span>
          <span>
            4K {isZh ? '价' : 'Px'}{' '}
            <b className={oi.px_chg_4_pct >= 0 ? 'bull' : 'bear'}>
              {oi.px_chg_4_pct >= 0 ? '+' : ''}
              {oi.px_chg_4_pct.toFixed(2)}%
            </b>
          </span>
        </div>
        {oiSvg && (
          <div className="df-svg-wrap">
            <div className="df-svg-leg">
              <span className="leg-oi">● OI</span>
              <span className="leg-px">┄ {isZh ? '价格' : 'Price'}</span>
            </div>
            <svg viewBox={`0 0 ${oiSvg.w} ${oiSvg.h}`} className="df-svg" preserveAspectRatio="none">
              <path d={oiSvg.pxPath} fill="none" stroke="#8C867A" strokeWidth="1.3" strokeDasharray="3 3" />
              <path d={oiSvg.oiPath} fill="none" stroke="#D95000" strokeWidth="2" />
            </svg>
          </div>
        )}
      </div>

      {/* 2. Real-time Liquidations */}
      <div className="df-sec">
        <div className="df-sec-head">
          <span>{isZh ? `② 实时强平 (监听${uptimeMin}分)` : `② Live Liq (${uptimeMin}m)`}</span>
          <div className="df-liq-tabs">
            {(['15m', '1h', '4h', '24h'] as const).map((w) => (
              <button
                key={w}
                type="button"
                className={liqWin === w ? 'active' : ''}
                onClick={() => setLiqWin(w)}
              >
                {w.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="df-liq-grid">
          <div className="df-liq-box short">
            <span>{isZh ? '爆空 (空单强平)' : 'Short Liq'}</span>
            <b>{fmtUsd(bkt.short_usd)}</b>
            <em>{bkt.short_count}{isZh ? '笔' : ''}</em>
          </div>
          <div className="df-liq-box long">
            <span>{isZh ? '爆多 (多单强平)' : 'Long Liq'}</span>
            <b>{fmtUsd(bkt.long_usd)}</b>
            <em>{bkt.long_count}{isZh ? '笔' : ''}</em>
          </div>
        </div>
        {totalLiq > 0 && (
          <div className="bias-bar df-liq-bar">
            <div className="bias-fill-bull" style={{ width: `${shortLiqPct}%` }} />
            <div className="bias-fill-bear" style={{ width: `${100 - shortLiqPct}%` }} />
          </div>
        )}
        {liq.recent && liq.recent.length > 0 && (
          <div className="df-recent-wrap">
            <button
              type="button"
              className="df-recent-toggle"
              onClick={() => setShowRecent((v) => !v)}
            >
              <span>{isZh ? `最近强平 (${liq.recent.length})` : `Recent (${liq.recent.length})`}</span>
              {showRecent ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>
            {showRecent && (
              <div className="df-recent-list">
                {liq.recent.map((ev, idx) => (
                  <div key={`${ev.time}-${idx}`} className="df-recent-row">
                    <span>{fmtTimeShort(ev.time)}</span>
                    <b className={ev.side === 'short' ? 'bull' : 'bear'}>
                      {ev.side === 'short' ? (isZh ? '爆空' : 'S-Liq') : isZh ? '爆多' : 'L-Liq'}
                    </b>
                    <span>{ev.price.toLocaleString('en-US', { maximumFractionDigits: 4 })}</span>
                    <b>{fmtUsd(ev.usd)}</b>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Funding Rate */}
      <div className="df-sec">
        <div className="df-sec-head">
          <span>{isZh ? '③ 资金费率' : '③ Funding Rate'}</span>
          <span className={`df-fund-tag ${fund.state}`}>{isZh ? fund.label_zh : fund.label_en}</span>
        </div>
        <div className="df-fund-row">
          <b className={fund.current_rate_pct >= 0 ? 'bull' : 'bear'}>
            {fund.current_rate_pct >= 0 ? '+' : ''}
            {fund.current_rate_pct.toFixed(4)}%
          </b>
          <div className="df-fund-bars" title={isZh ? '近8期资金费率走势' : 'Last 8 Funding Prints'}>
            {(fund.history || []).map((pt, i) => {
              const hPct = Math.max(12, Math.round((Math.abs(pt.rate_pct) / maxAbsFund) * 100));
              const isPos = pt.rate_pct >= 0;
              return (
                <span
                  key={`${pt.time}-${i}`}
                  className={`df-fb ${isPos ? 'pos' : 'neg'}`}
                  title={`${pt.rate_pct >= 0 ? '+' : ''}${pt.rate_pct.toFixed(4)}%`}
                >
                  <i style={{ height: `${hPct}%` }} />
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* 4. Long / Short Ratio */}
      <div className="df-sec">
        <div className="df-sec-head">
          <span>{isZh ? '④ 大户多空比' : '④ Top L/S Ratio'}</span>
          <span className={`df-ls-tag ${ls.state}`}>{isZh ? ls.label_zh : ls.label_en}</span>
        </div>
        <div className="df-ls-top">
          <span>
            {isZh ? `大户多 ${ls.top_long_pct}% / 空 ${ls.top_short_pct}%` : `L ${ls.top_long_pct}% / S ${ls.top_short_pct}%`}
          </span>
          <b className={ls.top_short_delta_pct <= -1.5 ? 'bull' : ls.top_short_delta_pct >= 1.5 ? 'bear' : ''}>
            {isZh ? '4K空头 ' : '4B S '}
            {ls.top_short_delta_pct >= 0 ? '+' : ''}
            {ls.top_short_delta_pct.toFixed(2)}pp
          </b>
        </div>
        <div className="bias-bar">
          <div className="bias-fill-bull" style={{ width: `${ls.top_long_pct}%` }} />
          <div className="bias-fill-bear" style={{ width: `${ls.top_short_pct}%` }} />
        </div>
        <div className="df-ls-sub">
          {isZh
            ? `全网账户：多 ${ls.global_long_pct}% / 空 ${ls.global_short_pct}% (比值 ${ls.global_ratio})`
            : `Global Acct: L ${ls.global_long_pct}% / S ${ls.global_short_pct}% (${ls.global_ratio})`}
        </div>
      </div>
    </div>
  );
};
