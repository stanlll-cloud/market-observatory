import React, { useEffect, useMemo, useState } from 'react';
import {
  generatePineScript,
  getPineFilename,
  type PineExportParams,
} from '../utils/pineExport';
import type { LangType } from '../types';

interface PineExportModalProps {
  open: boolean;
  params: PineExportParams | null;
  lang: LangType;
  onClose: () => void;
}

const REPO_URL = 'https://github.com/stanlll-cloud/market-observatory';

export const PineExportModal: React.FC<PineExportModalProps> = ({
  open,
  params,
  lang,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const code = useMemo(() => {
    if (!params) return '';
    return generatePineScript(params);
  }, [params]);

  const filename = useMemo(() => {
    if (!params) return 'Observatory_Plan.pine';
    return getPineFilename(params.symbol, params.interval, params.side);
  }, [params]);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !params) return null;

  const gate = params.riskGate;
  const sideText =
    params.side === 'bull'
      ? lang === 'zh'
        ? '做多 LONG'
        : 'LONG'
      : lang === 'zh'
      ? '做空 SHORT'
      : 'SHORT';

  const verdictBadge = gate
    ? gate.verdict === 'GO'
      ? `✅ ${lang === 'zh' ? gate.label_zh : gate.label_en}`
      : gate.verdict === 'GO_SMALLER'
      ? `⚠️ ${lang === 'zh' ? gate.label_zh : gate.label_en}`
      : `⛔ ${lang === 'zh' ? gate.label_zh : gate.label_en}`
    : null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = code;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pine-modal-backdrop" onClick={onClose}>
      <div className="pine-modal" onClick={(e) => e.stopPropagation()}>
        <div className="pine-modal-head">
          <div className="pine-head-left">
            <span className="pine-modal-title">
              {lang === 'zh' ? '导出 TradingView Pine v6 脚本' : 'Export TradingView Pine v6'}
            </span>
            <span className="pine-meta-pill">
              {params.symbol} · {params.interval.toUpperCase()} · {sideText}
            </span>
            {gate && verdictBadge && (
              <span className={`pine-gate-pill ${gate.verdict.toLowerCase()}`}>
                {verdictBadge}
              </span>
            )}
          </div>
          <button
            type="button"
            className="pine-close-btn"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <div className="pine-modal-actions">
          <button
            type="button"
            className={`pine-btn-primary ${copied ? 'copied' : ''}`}
            onClick={handleCopy}
          >
            {copied
              ? lang === 'zh'
                ? '✓ 已复制 · 去 TV 粘贴'
                : '✓ Copied · Paste in TV'
              : lang === 'zh'
              ? '复制 Pine 代码'
              : 'Copy Pine Code'}
          </button>
          <button
            type="button"
            className="pine-btn-secondary"
            onClick={handleDownload}
          >
            {lang === 'zh' ? '下载 .pine 文件' : 'Download .pine'}
          </button>
          <span className="pine-file-name">{filename}</span>
        </div>

        <div className="pine-steps-bar">
          {lang === 'zh'
            ? '① TradingView 底部打开 Pine 编辑器 → ② 全选粘贴代码 → ③ 点「添加到图表」'
            : '① Open Pine Editor in TradingView → ② Select all & paste → ③ Click "Add to chart"'}
        </div>

        <pre className="pine-code-box">
          <code>{code}</code>
        </pre>

        <div className="pine-modal-foot">
          <span>
            {lang === 'zh'
              ? '自动绘制入场区、1R 风险盒、T1/T2 盈亏目标、白/黄 20/60 均线与右上角硬风控面板 · '
              : 'Plots entry box, 1R risk, T1/T2, 20/60 MAs & Risk Gate HUD · '}
          </span>
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            github.com/stanlll-cloud/market-observatory
          </a>
        </div>
      </div>
    </div>
  );
};
