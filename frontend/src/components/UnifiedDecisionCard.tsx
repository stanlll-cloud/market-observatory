import React from 'react';
import type { LangType, UnifiedDecision } from '../types';

interface Props {
  decision?: UnifiedDecision | null;
  interval: string;
  lang: LangType;
}

export const UnifiedDecisionCard: React.FC<Props> = ({
  decision,
  interval,
  lang,
}) => {
  if (!decision) return null;
  const isZh = lang === 'zh';

  const actionMeta: Record<UnifiedDecision['action'], { zh: string; en: string; cls: string }> = {
    ENTER_LONG: { zh: '做多入场', en: 'ENTER LONG', cls: 'enter-long' },
    ENTER_SHORT: { zh: '做空入场', en: 'ENTER SHORT', cls: 'enter-short' },
    HOLD_LONG: { zh: '持多观望', en: 'HOLD LONG', cls: 'hold-long' },
    HOLD_SHORT: { zh: '持空观望', en: 'HOLD SHORT', cls: 'hold-short' },
    WAIT: { zh: '空仓观望', en: 'WAIT', cls: 'wait' },
  };
  const rgMeta: Record<UnifiedDecision['risk_gate'], { zh: string; en: string; cls: string }> = {
    GO: { zh: '风控可做', en: 'GO', cls: 'go' },
    GO_SMALLER: { zh: '风控轻仓', en: 'SMALLER', cls: 'go_smaller' },
    NO_GO: { zh: '风控别追', en: 'NO-GO', cls: 'no_go' },
  };

  const act = actionMeta[decision.action] || actionMeta.WAIT;
  const rg = rgMeta[decision.risk_gate] || rgMeta.NO_GO;

  return (
    <div className={`panel-card ud-card ${act.cls}`}>
      <div className="card-header">
        <span>{isZh ? `唯一决策结论 · ${interval.toUpperCase()}` : `Decision · ${interval.toUpperCase()}`}</span>
        <span className="advice-conf">
          {isZh ? '置信度' : 'Conf'} {decision.confidence}
        </span>
      </div>

      <div className="ud-headline">{isZh ? decision.headline_zh : decision.headline_en}</div>

      <div className="ud-badges">
        <span className={`ud-action-pill ${act.cls}`}>{isZh ? act.zh : act.en}</span>
        <span className={`ud-rg-pill ${rg.cls}`}>{isZh ? rg.zh : rg.en}</span>
        <span className="ud-size-pill">
          {decision.size_mult > 0
            ? isZh
              ? `仓位 ×${decision.size_mult}`
              : `Size ×${decision.size_mult}`
            : isZh
            ? '当前 0% 空仓'
            : '0% Flat'}
        </span>
        {decision.risk_parity_pct > 0 && (
          <span className="ud-rp-pill">
            {isZh ? `上限 ${decision.risk_parity_pct}%` : `Cap ${decision.risk_parity_pct}%`}
          </span>
        )}
      </div>

      <div className="ud-reason">
        <b>{isZh ? '核心依据：' : 'Key: '}</b>
        {isZh ? decision.reason_zh : decision.reason_en}
      </div>

      <div className="ud-trace">
        {decision.trace.map((st, idx) => (
          <div key={`${st.step}-${idx}`} className={`ud-trace-row ${st.status}`}>
            <span className="ud-step-idx">{idx + 1}</span>
            <span className="ud-step-tf">[{st.tf_zh}]</span>
            <span className="ud-step-name">{st.step}</span>
            <span className="ud-step-res">{st.result}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
