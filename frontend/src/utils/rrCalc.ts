import * as rrCalcMod from './rr-calc.js';
import type { CalcTradeFn, CalcTradeInput, CalcTradeResult } from './rr-calc.d.ts';

export type {
  CalcTradeErr,
  CalcTradeFn,
  CalcTradeInput,
  CalcTradeOk,
  CalcTradeResult,
  CalcTradeSide,
  CalcTradeVerdict,
} from './rr-calc.d.ts';

function resolveCalcTrade(): CalcTradeFn {
  const mod = rrCalcMod as unknown as { default?: unknown };
  if (typeof mod.default === 'function') {
    return mod.default as CalcTradeFn;
  }
  const g = globalThis as unknown as { calcTrade?: unknown };
  if (typeof g.calcTrade === 'function') {
    return g.calcTrade as CalcTradeFn;
  }
  if (typeof rrCalcMod === 'function') {
    return rrCalcMod as unknown as CalcTradeFn;
  }
  throw new Error('rr-calc.js failed to expose calcTrade function');
}

const calcTradeImpl = resolveCalcTrade();

export function calcTrade(input: CalcTradeInput): CalcTradeResult {
  return calcTradeImpl(input);
}
