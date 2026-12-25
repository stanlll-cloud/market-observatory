import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  LangType,
  OptionsChainLeg,
  OptionsChainResponse,
  OptionsChainRow,
} from '../types';
import './OptionsChainPage.css';

interface OptionsChainPageProps {
  lang: LangType;
  initialUnderlying?: string;
  onBackToWorkbench: () => void;
  onJumpToSymbol: (symbol: string) => void;
}

const VALID_OPT_SET = new Set([
  'BTCUSDT',
  'ETHUSDT',
  'XAUUSDT',
  'XAGUSDT',
  'BNBUSDT',
  'SOLUSDT',
  'XRPUSDT',
  'DOGEUSDT',
]);

function fmtNum(v: number | null | undefined, digits?: number): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '--';
  const d = digits !== undefined ? digits : v >= 100 ? 2 : v >= 1 ? 3 : 4;
  return v.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

function fmtOptPx(v: number | null | undefined, scale = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return '0.00';
  const d = v >= 100 ? 2 : Math.max(2, Math.min(scale, 4));
  return v.toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}

function fmtIv(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return '--';
  return `${v.toFixed(1)}%`;
}

function fmtOiUsd(v: number): string {
  if (!v || v <= 0) return '0';
  if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
  return `$${Math.round(v)}`;
}

function fitBadgeText(fit: OptionsChainLeg['target_fit']): { label: string; cls: string } | null {
  if (fit === 'within_t1') return { label: 'T1内', cls: 'within_t1' };
  if (fit === 'within_t2') return { label: 'T2内', cls: 'within_t2' };
  if (fit === 'beyond_t2') return { label: '超T2', cls: 'beyond_t2' };
  return null;
}

export const OptionsChainPage: React.FC<OptionsChainPageProps> = ({
  lang,
  initialUnderlying,
  onBackToWorkbench,
  onJumpToSymbol,
}) => {
  const defaultU = initialUnderlying && VALID_OPT_SET.has(initialUnderlying.toUpperCase())
    ? initialUnderlying.toUpperCase()
    : 'BTCUSDT';

  const [underlying, setUnderlying] = useState<string>(defaultU);
  const [expiry, setExpiry] = useState<string>('');
  const [data, setData] = useState<OptionsChainResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errMsg, setErrMsg] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [nearAtmOnly, setNearAtmOnly] = useState<boolean>(true);
  const [hideVacuum, setHideVacuum] = useState<boolean>(false);
  const [goldenOnly, setGoldenOnly] = useState<boolean>(false);
  const [selectedSymbol, setSelectedSymbol] = useState<string>('');
  const [qty, setQty] = useState<number>(1);
  const [mobileSide, setMobileSide] = useState<'CALL' | 'PUT' | 'BOTH'>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 768 ? 'PUT' : 'BOTH'
  );
  const userPickedMobileSideRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  const fetchChain = useCallback(
    async (u: string, exp: string, opts?: { silent?: boolean; force?: boolean }) => {
      const silent = opts?.silent ?? false;
      const force = opts?.force ?? false;
      if (abortRef.current) abortRef.current.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      if (!silent) {
        setLoading(true);
        setErrMsg('');
      }
      try {
        const qs = new URLSearchParams({ underlying: u });
        if (exp) qs.set('expiry', exp);
        if (force) qs.set('force', '1');
        const res = await fetch(`/api/options-chain?${qs.toString()}`, { signal: ctrl.signal });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json: OptionsChainResponse = await res.json();
        if (!json.ok) {
          if (!silent) setErrMsg(json.error || '加载期权链失败');
        } else {
          setData(json);
          setErrMsg('');
          if (!exp && json.expiry?.code) {
            setExpiry(json.expiry.code);
          }
        }
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return;
        if (!silent) setErrMsg(String(e));
      } finally {
        if (!silent && abortRef.current === ctrl) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void fetchChain(underlying, expiry, { silent: false });
    return () => {
      abortRef.current?.abort();
    };
  }, [underlying, expiry, fetchChain]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchChain(underlying, expiry, { silent: true });
    }, 5000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, underlying, expiry, fetchChain]);

  const handleSelectUnderlying = (u: string) => {
    if (u === underlying) return;
    setSelectedSymbol('');
    setExpiry('');
    setUnderlying(u);
  };

  const handleSelectExpiry = (code: string) => {
    if (code === expiry) return;
    setSelectedSymbol('');
    setExpiry(code);
  };

  const filteredRows = useMemo<OptionsChainRow[]>(() => {
    if (!data?.rows?.length) return [];
    let list = data.rows;
    if (nearAtmOnly && data.spot_price > 0 && list.length > 24) {
      let atmIdx = 0;
      let bestDist = Infinity;
      list.forEach((r, idx) => {
        const d = Math.abs(r.strike - data.spot_price);
        if (d < bestDist) {
          bestDist = d;
          atmIdx = idx;
        }
      });
      const lo = Math.max(0, atmIdx - 12);
      const hi = Math.min(list.length, atmIdx + 13);
      list = list.slice(lo, hi);
    }
    if (hideVacuum) {
      list = list.filter((r) => {
        const cOk = r.call && (r.call.liq_grade === 'good' || r.call.liq_grade === 'fair');
        const pOk = r.put && (r.put.liq_grade === 'good' || r.put.liq_grade === 'fair');
        return Boolean(cOk || pOk);
      });
    }
    if (goldenOnly) {
      list = list.filter((r) => Boolean(r.call?.is_golden_delta || r.put?.is_golden_delta));
    }
    return list;
  }, [data, nearAtmOnly, hideVacuum, goldenOnly]);

  const selectedLeg = useMemo<OptionsChainLeg | null>(() => {
    if (!selectedSymbol || !data?.rows?.length) return null;
    for (const r of data.rows) {
      if (r.call?.symbol === selectedSymbol) return r.call;
      if (r.put?.symbol === selectedSymbol) return r.put;
    }
    return null;
  }, [data, selectedSymbol]);

  const spotInsertIndex = useMemo<number>(() => {
    if (!data || data.spot_price <= 0 || !filteredRows.length) return -1;
    const idx = filteredRows.findIndex((r) => r.strike > data.spot_price);
    return idx === -1 ? filteredRows.length : idx;
  }, [data, filteredRows]);

  const decision = data?.decision || null;
  const recSide = decision?.recommended_side || 'BOTH';
  useEffect(() => {
    if (userPickedMobileSideRef.current) return;
    if (typeof window === 'undefined' || window.innerWidth > 768) return;
    if (recSide === 'CALL' || recSide === 'PUT') {
      setMobileSide(recSide);
    }
  }, [recSide]);
  const permClass =
    recSide === 'CALL' ? 'call' : recSide === 'PUT' ? 'put' : recSide === 'BOTH' ? 'both' : 'wait';
  const permLabel =
    decision?.permission === 'LONG_ONLY'
      ? '只做多 / 优先看涨 Call'
      : decision?.permission === 'SHORT_ONLY'
      ? '只做空 / 优先看跌 Put'
      : decision?.permission === 'BOTH_SMALL'
      ? '双向轻仓'
      : '观望 / 暂不开仓';

  const isMostlyVacuum = Boolean(
    data && (data.tradable_count === 0 || data.vacuum_ratio_pct >= 70)
  );

  const renderLegCells = (leg: OptionsChainLeg | null, side: 'CALL' | 'PUT') => {
    if (!leg) {
      const empty = Array.from({ length: 7 });
      return empty.map((_, i) => (
        <td key={`${side}-e-${i}`} className="vacuum-leg">
          --
        </td>
      ));
    }
    const isVac = leg.liq_grade === 'vacuum' || leg.liq_grade === 'no_ask' || leg.liq_grade === 'no_bid';
    const isSel = selectedSymbol === leg.symbol;
    const cls = [
      side === 'CALL' ? 'call-cell' : 'put-cell',
      leg.is_itm ? (side === 'CALL' ? 'itm-call' : 'itm-put') : '',
      leg.is_golden_delta ? 'golden-leg' : '',
      isVac ? 'vacuum-leg' : '',
      isSel ? 'selected-leg' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const onPick = () => setSelectedSymbol(isSel ? '' : leg.symbol);
    const fit = fitBadgeText(leg.target_fit);

    const cellOi = (
      <td key="oi" className={cls} onClick={onPick}>
        {fmtOiUsd(leg.oi_usd)}
      </td>
    );
    const cellBe = (
      <td key="be" className={cls} onClick={onPick}>
        <span>
          {leg.be_move_pct !== null ? `${side === 'CALL' ? '+' : '-'}${leg.be_move_pct.toFixed(1)}%` : '--'}
          {fit && <em className={`opt-fit-tag ${fit.cls}`}>{fit.label}</em>}
        </span>
        <span className="opt-sub-iv">
          日耗 {leg.theta_pct_of_ask !== null ? `-${leg.theta_pct_of_ask.toFixed(1)}%` : '--'}
        </span>
      </td>
    );
    const cellDelta = (
      <td key="delta" className={cls} onClick={onPick}>
        {leg.delta.toFixed(2)}
        {leg.is_golden_delta && <span className="opt-sub-iv" style={{ color: '#c2410c' }}>黄金档</span>}
      </td>
    );
    const cellAsk = (
      <td key="ask" className={cls} onClick={onPick}>
        <span className="opt-px-ask">{fmtOptPx(leg.ask, leg.price_scale)}</span>
        <span className="opt-sub-iv">{fmtIv(leg.ask_iv)}</span>
      </td>
    );
    const cellMark = (
      <td key="mark" className={cls} onClick={onPick}>
        <span className="opt-px-mark">{fmtOptPx(leg.mark, leg.price_scale)}</span>
        <span className="opt-sub-iv">{fmtIv(leg.mark_iv)}</span>
      </td>
    );
    const cellBid = (
      <td key="bid" className={cls} onClick={onPick}>
        <span className="opt-px-bid">{fmtOptPx(leg.bid, leg.price_scale)}</span>
        <span className="opt-sub-iv">{fmtIv(leg.bid_iv)}</span>
      </td>
    );
    const cellLiq = (
      <td key="liq" className={cls} onClick={onPick}>
        <span className={`opt-liq-badge ${leg.liq_grade}`}>{leg.liq_label_zh}</span>
      </td>
    );

    if (side === 'CALL') {
      return [cellOi, cellBe, cellDelta, cellAsk, cellMark, cellBid, cellLiq];
    }
    return [cellLiq, cellBid, cellMark, cellAsk, cellDelta, cellBe, cellOi];
  };

  return (
    <div className="opt-page">
      {/* 1. 8-Underlying Strip */}
      <div className="opt-top-bar">
        <div className="opt-u-strip">
          {(data?.underlyings?.length
            ? data.underlyings
            : Array.from(VALID_OPT_SET).map((s) => ({
                symbol: s,
                asset: s.replace('USDT', ''),
                index_price: 0,
                contract_count: 0,
                expiry_count: 0,
              }))
          ).map((u) => (
            <button
              key={u.symbol}
              type="button"
              className={`opt-u-btn ${underlying === u.symbol ? 'active' : ''}`}
              onClick={() => handleSelectUnderlying(u.symbol)}
            >
              <span>{u.symbol}</span>
              {u.index_price > 0 && <span className="opt-u-px">{fmtNum(u.index_price)}</span>}
            </button>
          ))}
        </div>
        <div className="opt-top-actions">
          <button
            type="button"
            className="opt-action-btn primary"
            onClick={() => onJumpToSymbol(underlying)}
          >
            {lang === 'zh' ? `去主图看 ${underlying} K线` : `Open ${underlying} Chart`}
          </button>
          <button type="button" className="opt-action-btn" onClick={onBackToWorkbench}>
            {lang === 'zh' ? '返回看盘台' : 'Back'}
          </button>
        </div>
      </div>

      {/* 2. Expiry & Filter Controls */}
      <div className="opt-control-bar">
        <div className="opt-exp-row">
          {data?.expiries?.map((e) => (
            <button
              key={e.code}
              type="button"
              className={`opt-exp-btn ${e.is_swing_sweet ? 'sweet' : ''} ${
                expiry === e.code ? 'active' : ''
              }`}
              onClick={() => handleSelectExpiry(e.code)}
            >
              <span>
                {e.date}
                {e.is_swing_sweet && <em className="opt-sweet-dot">波段甜区</em>}
              </span>
              <small>{e.dte_label_zh}</small>
            </button>
          ))}
        </div>
        <div className="opt-filter-row">
          <div className="opt-filter-group">
            <button
              type="button"
              className={`opt-pill-btn ${nearAtmOnly ? 'active' : ''}`}
              onClick={() => setNearAtmOnly((v) => !v)}
            >
              仅看现价 ±12 档
            </button>
            <button
              type="button"
              className={`opt-pill-btn ${hideVacuum ? 'active' : ''}`}
              onClick={() => setHideVacuum((v) => !v)}
            >
              隐藏流动性真空
            </button>
            <button
              type="button"
              className={`opt-pill-btn ${goldenOnly ? 'active' : ''}`}
              onClick={() => setGoldenOnly((v) => !v)}
            >
              仅看黄金 Delta (0.22~0.55)
            </button>
          </div>
          <div className="opt-filter-group">
            <button
              type="button"
              className={`opt-pill-btn live ${autoRefresh ? 'active' : ''}`}
              onClick={() => setAutoRefresh((v) => !v)}
            >
              {autoRefresh ? '● 5s 实时同步中' : '○ 已暂停自动刷新'}
            </button>
            <button
              type="button"
              className="opt-pill-btn"
              onClick={() => void fetchChain(underlying, expiry, { silent: false, force: true })}
            >
              立即刷新
            </button>
            {data?.updated_at && (
              <span className="opt-updated-tag">币安官方公开行情 · {data.updated_at} UTC</span>
            )}
          </div>
        </div>
      </div>

      {errMsg && <div className="opt-error">⚠️ 币安期权接口异常：{errMsg}</div>}

      {/* 3. Unified Dual-MA Lock & Top Picks / Vacuum Guard */}
      {data && (
        <div className="opt-intel-grid">
          <div className="opt-card">
            <div className="opt-card-head">
              <span className="opt-card-title">
                双均线联动方向锁 ({decision?.interval?.toUpperCase() || '4H'} + 1D)
              </span>
              <span className={`opt-perm-badge ${permClass}`}>{permLabel}</span>
            </div>
            <div className="opt-headline">
              {decision?.headline_zh || '当前标的暂未同步到 K 线方向锁，请按盘口流动性与个人策略独立判断。'}
            </div>
            <div className="opt-kpi-row">
              <div className="opt-kpi">
                <span>标的指数</span>
                <b>{fmtNum(data.spot_price)}</b>
              </div>
              <div className="opt-kpi">
                <span>ATM 波动率</span>
                <b>{fmtIv(data.atm_iv)}</b>
              </div>
              <div className="opt-kpi">
                <span>Max Pain 最大痛点</span>
                <b>{data.max_pain > 0 ? fmtNum(data.max_pain, data.max_pain >= 100 ? 0 : 2) : '--'}</b>
              </div>
              <div className="opt-kpi">
                <span>Put/Call OI 比</span>
                <b>{data.pc_oi_ratio !== null ? data.pc_oi_ratio.toFixed(2) : '--'}</b>
              </div>
              <div className="opt-kpi">
                <span>可交易 / 真空合约</span>
                <b className={data.tradable_count === 0 ? 'bad' : data.vacuum_ratio_pct >= 50 ? 'warn' : 'good'}>
                  {data.tradable_count} / {data.vacuum_count}
                </b>
              </div>
            </div>
          </div>

          <div className="opt-card">
            <div className="opt-card-head">
              <span className="opt-card-title">严选黄金区间合约 (点差 &lt; 20% · Delta 0.22~0.55)</span>
              <span className="opt-updated-tag">到期：{data.expiry?.date || '--'}</span>
            </div>
            {isMostlyVacuum ? (
              <div className="opt-vacuum-banner">
                ⚠️ 当前到期日流动性真空率高达 {data.vacuum_ratio_pct}%（{data.vacuum_count}/{data.vacuum_count + data.tradable_count} 个合约无卖盘、无买盘或点差 &gt; 20%），买进极难平仓且进场即大幅浮亏，不建议下单。
              </div>
            ) : data.top_picks.length === 0 ? (
              <div className="opt-empty" style={{ padding: '14px 8px' }}>
                当前到期日与方向锁下暂无同时满足「点差 ≤ 20%」和「Delta 0.22~0.55」的合约，可切到更近/更远到期日查看。
              </div>
            ) : (
              <div className="opt-picks-list">
                {data.top_picks.map((p) => {
                  const fit = fitBadgeText(p.target_fit);
                  return (
                    <button
                      key={p.symbol}
                      type="button"
                      className={`opt-pick-item ${selectedSymbol === p.symbol ? 'selected' : ''}`}
                      onClick={() => setSelectedSymbol(selectedSymbol === p.symbol ? '' : p.symbol)}
                    >
                      <div className="opt-pick-top">
                        <span className={p.side === 'CALL' ? 'call' : 'put'}>
                          {p.side === 'CALL' ? '看涨 Call' : '看跌 Put'} {fmtNum(p.strike, p.strike >= 100 ? 0 : 2)}
                        </span>
                        <span className={`opt-liq-badge ${p.liq_grade}`}>
                          {p.spread_pct !== null ? `${p.spread_pct.toFixed(1)}%` : '--'}
                        </span>
                      </div>
                      <div className="opt-pick-meta">
                        买价 <b>{fmtOptPx(p.entry_px)}</b> · Δ {p.delta.toFixed(2)} · IV {fmtIv(p.mark_iv)}
                      </div>
                      <div className="opt-pick-meta">
                        回本需{' '}
                        <b>
                          {p.be_move_pct !== null ? `${p.side === 'CALL' ? '+' : '-'}${p.be_move_pct.toFixed(1)}%` : '--'}
                        </b>{' '}
                        · 日耗 {p.theta_pct_of_ask !== null ? `-${p.theta_pct_of_ask.toFixed(1)}%` : '--'}
                        {fit && <em className={`opt-fit-tag ${fit.cls}`}>{fit.label}</em>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Selected Contract Interactive Risk Inspector */}
      {selectedLeg && (
        <div className="opt-inspector">
          <div className="opt-insp-left">
            <div className="opt-insp-sym">
              <span>{selectedLeg.symbol}</span>
              <span className={`opt-liq-badge ${selectedLeg.liq_grade}`}>{selectedLeg.liq_label_zh}</span>
            </div>
            <label className="opt-insp-qty">
              试算张数
              <input
                type="number"
                min={0.01}
                step={0.1}
                value={qty}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setQty(Number.isFinite(v) && v > 0 ? v : 1);
                }}
              />
            </label>
          </div>
          <div className="opt-insp-metrics">
            <div className="opt-insp-m">
              <span>买入权利金成本</span>
              <b>${fmtNum(selectedLeg.entry_px * selectedLeg.unit * qty, 2)}</b>
            </div>
            <div className="opt-insp-m">
              <span>到期回本价</span>
              <b>
                {fmtNum(selectedLeg.breakeven)} (
                {selectedLeg.be_move_pct !== null
                  ? `${selectedLeg.side === 'CALL' ? '+' : '-'}${selectedLeg.be_move_pct.toFixed(1)}%`
                  : '--'}
                )
              </b>
            </div>
            <div className="opt-insp-m">
              <span>每日时间损耗 (Theta)</span>
              <b className="warn">
                -${fmtNum(selectedLeg.daily_theta_usd * qty, 2)}/天 (
                {selectedLeg.theta_pct_of_ask !== null ? `-${selectedLeg.theta_pct_of_ask.toFixed(1)}%` : '--'})
              </b>
            </div>
            <div className="opt-insp-m">
              <span>买一卖一即刻滑点损耗</span>
              <b
                className={
                  selectedLeg.liq_grade === 'good'
                    ? 'ok'
                    : selectedLeg.liq_grade === 'fair'
                    ? 'warn'
                    : 'bad'
                }
              >
                {selectedLeg.bid > 0 && selectedLeg.ask > 0
                  ? `-$${fmtNum(Math.max(0, selectedLeg.ask - selectedLeg.bid) * selectedLeg.unit * qty, 2)}`
                  : '无完整双边盘口'}
              </b>
            </div>
            <div className="opt-insp-m">
              <span>双均线目标可达性</span>
              <b
                className={
                  selectedLeg.target_fit === 'within_t1'
                    ? 'ok'
                    : selectedLeg.target_fit === 'within_t2'
                    ? 'warn'
                    : 'bad'
                }
              >
                {selectedLeg.target_fit === 'within_t1'
                  ? 'T1 内可回本 ✅'
                  : selectedLeg.target_fit === 'within_t2'
                  ? '需到 T2 回本 ⚠️'
                  : selectedLeg.target_fit === 'beyond_t2'
                  ? '超出 T2 难回本 ⛔'
                  : '无目标参考'}
              </b>
            </div>
            <button type="button" className="opt-insp-close" onClick={() => setSelectedSymbol('')}>
              关闭
            </button>
          </div>
        </div>
      )}

      {/* 5. Mobile Side Switcher + 1:1 Binance-Style T-Quote Table */}
      <div className="opt-mobile-side-tabs" role="tablist">
        <button
          type="button"
          className={mobileSide === 'CALL' ? 'active call' : ''}
          onClick={() => {
            userPickedMobileSideRef.current = true;
            setMobileSide('CALL');
          }}
        >
          看涨 CALL {recSide === 'CALL' ? '★' : ''}
        </button>
        <button
          type="button"
          className={mobileSide === 'PUT' ? 'active put' : ''}
          onClick={() => {
            userPickedMobileSideRef.current = true;
            setMobileSide('PUT');
          }}
        >
          看跌 PUT {recSide === 'PUT' ? '★' : ''}
        </button>
        <button
          type="button"
          className={mobileSide === 'BOTH' ? 'active' : ''}
          onClick={() => {
            userPickedMobileSideRef.current = true;
            setMobileSide('BOTH');
          }}
        >
          全表 T型
        </button>
      </div>

      <div className="opt-table-card">
        {loading && !data ? (
          <div className="opt-empty">⏳ 正在直连币安期权官方行情（eapi.binance.com）...</div>
        ) : filteredRows.length === 0 ? (
          <div className="opt-empty">当前筛选条件下无匹配合约，请关闭「隐藏流动性真空」或「仅看黄金 Delta」重试。</div>
        ) : mobileSide !== 'BOTH' ? (
          <div className="opt-table-scroll">
            <table className="opt-table opt-table-single">
              <thead>
                <tr className="opt-sub-row">
                  <th className="grp-strike">行权价</th>
                  <th>买一 / 卖一</th>
                  <th>标记 / IV</th>
                  <th>Delta</th>
                  <th>流动性</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => {
                  const showSpotBefore = idx === spotInsertIndex;
                  const isMaxPain = data && data.max_pain > 0 && row.strike === data.max_pain;
                  const leg = mobileSide === 'CALL' ? row.call : row.put;
                  const isVac = !leg || leg.liq_grade === 'vacuum' || leg.liq_grade === 'no_ask' || leg.liq_grade === 'no_bid';
                  const isSel = Boolean(leg && selectedSymbol === leg.symbol);
                  const cls = [
                    mobileSide === 'CALL' ? 'call-cell' : 'put-cell',
                    leg?.is_itm ? (mobileSide === 'CALL' ? 'itm-call' : 'itm-put') : '',
                    leg?.is_golden_delta ? 'golden-leg' : '',
                    isVac ? 'vacuum-leg' : '',
                    isSel ? 'selected-leg' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  const onPick = () => leg && setSelectedSymbol(isSel ? '' : leg.symbol);
                  return (
                    <React.Fragment key={row.strike}>
                      {showSpotBefore && data && (
                        <tr className="opt-spot-divider">
                          <td colSpan={5}>
                            <span className="opt-spot-pill">
                              指数 {fmtNum(data.spot_price)}
                              {data.atm_iv !== null ? ` · ATM IV ${data.atm_iv.toFixed(1)}%` : ''}
                            </span>
                          </td>
                        </tr>
                      )}
                      <tr>
                        <td
                          className={`strike-col ${isMaxPain ? 'max-pain' : ''}`}
                          onClick={onPick}
                        >
                          {fmtNum(row.strike, row.strike >= 100 ? 0 : 2)}
                          {isMaxPain && (
                            <span className="opt-sub-iv" style={{ color: '#c2410c' }}>
                              痛点
                            </span>
                          )}
                        </td>
                        <td className={cls} onClick={onPick}>
                          {leg ? (
                            <>
                              <span className="opt-px-bid">{fmtOptPx(leg.bid, leg.price_scale)}</span>
                              <span className="opt-sub-iv opt-px-ask">{fmtOptPx(leg.ask, leg.price_scale)}</span>
                            </>
                          ) : (
                            '--'
                          )}
                        </td>
                        <td className={cls} onClick={onPick}>
                          {leg ? (
                            <>
                              <span className="opt-px-mark">{fmtOptPx(leg.mark, leg.price_scale)}</span>
                              <span className="opt-sub-iv">{fmtIv(leg.mark_iv)}</span>
                            </>
                          ) : (
                            '--'
                          )}
                        </td>
                        <td className={cls} onClick={onPick}>
                          {leg ? (
                            <>
                              {leg.delta.toFixed(2)}
                              {leg.is_golden_delta && (
                                <span className="opt-sub-iv" style={{ color: '#c2410c' }}>
                                  黄金
                                </span>
                              )}
                            </>
                          ) : (
                            '--'
                          )}
                        </td>
                        <td className={cls} onClick={onPick}>
                          {leg ? (
                            <span className={`opt-liq-badge ${leg.liq_grade}`}>{leg.liq_label_zh}</span>
                          ) : (
                            '--'
                          )}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
                {spotInsertIndex === filteredRows.length && data && (
                  <tr className="opt-spot-divider">
                    <td colSpan={5}>
                      <span className="opt-spot-pill">
                        指数 {fmtNum(data.spot_price)}
                        {data.atm_iv !== null ? ` · ATM IV ${data.atm_iv.toFixed(1)}%` : ''}
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="opt-table-scroll">
            <table className="opt-table">
              <thead>
                <tr className="opt-group-row">
                  <th
                    colSpan={7}
                    className={`grp-call ${recSide === 'CALL' ? 'rec' : ''}`}
                  >
                    看涨期权 CALL {recSide === 'CALL' ? '· 双均线建议优先侧' : ''}
                  </th>
                  <th className="grp-strike">行权价</th>
                  <th
                    colSpan={7}
                    className={`grp-put ${recSide === 'PUT' ? 'rec' : ''}`}
                  >
                    看跌期权 PUT {recSide === 'PUT' ? '· 双均线建议优先侧' : ''}
                  </th>
                </tr>
                <tr className="opt-sub-row">
                  <th>持仓量(U)</th>
                  <th>回本/日耗</th>
                  <th>Delta</th>
                  <th>卖价/IV</th>
                  <th>标记/IV</th>
                  <th>买价/IV</th>
                  <th>流动性</th>
                  <th className="grp-strike">Strike</th>
                  <th>流动性</th>
                  <th>买价/IV</th>
                  <th>标记/IV</th>
                  <th>卖价/IV</th>
                  <th>Delta</th>
                  <th>回本/日耗</th>
                  <th>持仓量(U)</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => {
                  const showSpotBefore = idx === spotInsertIndex;
                  const isMaxPain = data && data.max_pain > 0 && row.strike === data.max_pain;
                  return (
                    <React.Fragment key={row.strike}>
                      {showSpotBefore && data && (
                        <tr className="opt-spot-divider">
                          <td colSpan={15}>
                            <span className="opt-spot-pill">
                              当前指数价 {data.underlying}：{fmtNum(data.spot_price)}
                              {data.atm_iv !== null ? ` · ATM IV ${data.atm_iv.toFixed(1)}%` : ''}
                            </span>
                          </td>
                        </tr>
                      )}
                      <tr>
                        {renderLegCells(row.call, 'CALL')}
                        <td
                          className={`strike-col ${isMaxPain ? 'max-pain' : ''}`}
                          title={isMaxPain ? '最大痛点 Max Pain' : undefined}
                        >
                          {fmtNum(row.strike, row.strike >= 100 ? 0 : 2)}
                          {isMaxPain && (
                            <span className="opt-sub-iv" style={{ color: '#c2410c' }}>
                              痛点
                            </span>
                          )}
                        </td>
                        {renderLegCells(row.put, 'PUT')}
                      </tr>
                    </React.Fragment>
                  );
                })}
                {spotInsertIndex === filteredRows.length && data && (
                  <tr className="opt-spot-divider">
                    <td colSpan={15}>
                      <span className="opt-spot-pill">
                        当前指数价 {data.underlying}：{fmtNum(data.spot_price)}
                        {data.atm_iv !== null ? ` · ATM IV ${data.atm_iv.toFixed(1)}%` : ''}
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
