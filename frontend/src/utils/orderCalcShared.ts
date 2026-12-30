import type { CalcTradeOk, CalcTradeSide, CalcTradeVerdict } from './rrCalc';

export interface OrderCalcState {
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

export type OrderCalcFieldKey = Exclude<keyof OrderCalcState, 'side'>;

export const ORDER_CALC_STORAGE_KEY = 'obs_order_calc_v1';

export const ORDER_CALC_DEFAULT: OrderCalcState = {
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

export const ORDER_CALC_FIELD_KEYS: OrderCalcFieldKey[] = [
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

export const VERDICT_LABEL: Record<CalcTradeVerdict, string> = {
  open: '可以开',
  resize: '减小仓位再开',
  skip: '不开',
};

export function loadOrderCalcState(): OrderCalcState {
  if (typeof window === 'undefined') return { ...ORDER_CALC_DEFAULT };
  try {
    const raw = window.localStorage.getItem(ORDER_CALC_STORAGE_KEY);
    if (!raw) return { ...ORDER_CALC_DEFAULT };
    const parsed = JSON.parse(raw) as Partial<Record<keyof OrderCalcState, unknown>>;
    const next: OrderCalcState = { ...ORDER_CALC_DEFAULT };
    if (parsed.side === 'long' || parsed.side === 'short') {
      next.side = parsed.side;
    }
    for (const k of ORDER_CALC_FIELD_KEYS) {
      if (parsed[k] !== undefined && parsed[k] !== null) {
        next[k] = String(parsed[k]);
      }
    }
    return next;
  } catch {
    return { ...ORDER_CALC_DEFAULT };
  }
}

export function saveOrderCalcState(state: OrderCalcState): void {
  try {
    window.localStorage.setItem(ORDER_CALC_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function cleanCalcVal(v: string): string {
  return v.replace(/,/g, '').trim();
}

export function buildCleanedInput(state: OrderCalcState): Record<OrderCalcFieldKey, string> {
  const out = {} as Record<OrderCalcFieldKey, string>;
  for (const k of ORDER_CALC_FIELD_KEYS) {
    out[k] = cleanCalcVal(state[k]);
  }
  return out;
}

export function fmtCalcPx(x: number): string {
  const a = Math.abs(x);
  const d = a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 3 : 5;
  return x.toLocaleString('en-US', { maximumFractionDigits: d });
}

export function fmtCalcU(x: number): string {
  return `${x.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} U`;
}

export function formatEditablePrice(price: number): string {
  if (!(price > 0) || !Number.isFinite(price)) return '';
  if (price >= 1000) return price.toFixed(2).replace(/\.00$/, '');
  if (price >= 1) return price.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return price.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

export function buildOrderSummaryText(
  side: CalcTradeSide,
  cleaned: Record<OrderCalcFieldKey, string>,
  result: CalcTradeOk
): string {
  const d = new Date();
  const p2 = (x: number) => String(x).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  return [
    stamp,
    side === 'long' ? '做多' : '做空',
    `入场 ${cleaned.entry}`,
    `认错 ${cleaned.stop}`,
    `TP1 ${cleaned.tp1}`,
    cleaned.tp2 ? `TP2 ${cleaned.tp2}` : '',
    `${cleaned.margin}U × ${cleaned.leverage}倍`,
    `盈亏比 ${result.rr.toFixed(2)}`,
    `到线亏 ${fmtCalcU(result.loss)}`,
  ]
    .filter(Boolean)
    .join(' | ');
}

export function copyTextWithFallback(text: string, onSuccess: () => void): void {
  if (!text) return;
  const fallbackCopy = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      if (document.execCommand('copy')) onSuccess();
    } catch {
      // ignore copy errors
    }
    ta.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(onSuccess, fallbackCopy);
  } else {
    fallbackCopy();
  }
}
