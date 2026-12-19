import React, { useEffect, useState } from 'react';
import { Crosshair, Trash2 } from 'lucide-react';
import type { LangType, UserPositionLine } from '../types';

interface Props {
  symbol: string;
  currentPrice: number;
  position: UserPositionLine | null;
  lang: LangType;
  onSave: (pos: UserPositionLine | null) => void;
}

export const UserPositionCard: React.FC<Props> = ({
  symbol,
  currentPrice,
  position,
  lang,
  onSave,
}) => {
  const isZh = lang === 'zh';
  const [editing, setEditing] = useState<boolean>(false);
  const [side, setSide] = useState<'long' | 'short'>(position?.side || 'short');
  const [entryStr, setEntryStr] = useState<string>(position?.entry ? String(position.entry) : '');
  const [stopStr, setStopStr] = useState<string>(position?.stop ? String(position.stop) : '');
  const [tpStr, setTpStr] = useState<string>(position?.tp ? String(position.tp) : '');

  useEffect(() => {
    setSide(position?.side || 'short');
    setEntryStr(position?.entry ? String(position.entry) : '');
    setStopStr(position?.stop ? String(position.stop) : '');
    setTpStr(position?.tp ? String(position.tp) : '');
    setEditing(false);
  }, [symbol, position]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const entry = Number(entryStr);
    if (!Number.isFinite(entry) || entry <= 0) return;
    const stop = Number(stopStr);
    const tp = Number(tpStr);
    onSave({
      side,
      entry,
      stop: Number.isFinite(stop) && stop > 0 ? stop : undefined,
      tp: Number.isFinite(tp) && tp > 0 ? tp : undefined,
    });
    setEditing(false);
  };

  let pnlPct: number | null = null;
  if (position && position.entry > 0 && currentPrice > 0) {
    pnlPct =
      position.side === 'long'
        ? ((currentPrice - position.entry) / position.entry) * 100
        : ((position.entry - currentPrice) / position.entry) * 100;
  }

  return (
    <div className="panel-card up-card">
      <div className="card-header">
        <span className="up-title-wrap">
          <Crosshair size={13} className="up-ico" />
          <span>{isZh ? '我的真实持仓线' : 'My Real Position'}</span>
        </span>
        <div className="up-head-actions">
          {position && (
            <button
              type="button"
              className="hl-icon-btn"
              onClick={() => onSave(null)}
              title={isZh ? '清除持仓线' : 'Clear position'}
            >
              <Trash2 size={12} />
            </button>
          )}
          <button
            type="button"
            className="up-toggle-btn"
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? (isZh ? '取消' : 'Cancel') : position ? (isZh ? '修改' : 'Edit') : isZh ? '+ 标记持仓' : '+ Add'}
          </button>
        </div>
      </div>

      {!editing && position && (
        <div className="up-summary">
          <div className="up-sum-top">
            <span className={`up-side-pill ${position.side}`}>
              {position.side === 'long' ? (isZh ? '实盘多单' : 'LONG') : isZh ? '实盘空单' : 'SHORT'}
            </span>
            <b className="up-entry-px">{position.entry.toLocaleString('en-US', { maximumFractionDigits: 4 })}</b>
            {pnlPct !== null && (
              <span className={`up-pnl ${pnlPct >= 0 ? 'bull' : 'bear'}`}>
                {pnlPct >= 0 ? '+' : ''}
                {pnlPct.toFixed(2)}%
              </span>
            )}
          </div>
          <div className="up-sum-sub">
            <span>
              {isZh ? '止损 ' : 'SL '}
              <b>{position.stop ? position.stop.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '-'}</b>
            </span>
            <span>
              {isZh ? '止盈 ' : 'TP '}
              <b>{position.tp ? position.tp.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '-'}</b>
            </span>
          </div>
        </div>
      )}

      {!editing && !position && (
        <div className="up-empty">
          {isZh ? `录入你的 ${symbol} 开仓/止损/止盈，将在主图实线优先显示（与系统预案区分）。` : `Mark your ${symbol} real entry/SL/TP directly on chart.`}
        </div>
      )}

      {editing && (
        <form className="up-form" onSubmit={handleSave}>
          <div className="up-side-tabs">
            <button
              type="button"
              className={side === 'long' ? 'active long' : ''}
              onClick={() => setSide('long')}
            >
              {isZh ? '多单' : 'Long'}
            </button>
            <button
              type="button"
              className={side === 'short' ? 'active short' : ''}
              onClick={() => setSide('short')}
            >
              {isZh ? '空单' : 'Short'}
            </button>
          </div>
          <div className="up-inputs">
            <label>
              <span>{isZh ? '开仓价' : 'Entry'}</span>
              <input
                type="number"
                step="any"
                required
                placeholder={currentPrice ? String(currentPrice) : '0'}
                value={entryStr}
                onChange={(e) => setEntryStr(e.target.value)}
              />
            </label>
            <label>
              <span>{isZh ? '止损' : 'SL'}</span>
              <input
                type="number"
                step="any"
                placeholder={isZh ? '选填' : 'Opt'}
                value={stopStr}
                onChange={(e) => setStopStr(e.target.value)}
              />
            </label>
            <label>
              <span>{isZh ? '止盈' : 'TP'}</span>
              <input
                type="number"
                step="any"
                placeholder={isZh ? '选填' : 'Opt'}
                value={tpStr}
                onChange={(e) => setTpStr(e.target.value)}
              />
            </label>
          </div>
          <button type="submit" className="up-save-btn">
            {isZh ? '画到主图上' : 'Pin to Chart'}
          </button>
        </form>
      )}
    </div>
  );
};
