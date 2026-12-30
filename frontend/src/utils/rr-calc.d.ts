export type CalcTradeSide = 'long' | 'short';

export type CalcTradeVerdict = 'open' | 'resize' | 'skip';

export interface CalcTradeInput {
  side: CalcTradeSide;
  entry: number | string | null | undefined;
  stop: number | string | null | undefined;
  tp1: number | string | null | undefined;
  tp2?: number | string | null | undefined;
  tp1Pct?: number | string | null | undefined;
  margin: number | string | null | undefined;
  leverage: number | string | null | undefined;
  equity?: number | string | null | undefined;
  riskPct?: number | string | null | undefined;
  feePct?: number | string | null | undefined;
  fundingPct?: number | string | null | undefined;
  holdDays?: number | string | null | undefined;
  mmrPct?: number | string | null | undefined;
  minRR?: number | string | null | undefined;
}

export interface CalcTradeOk {
  ok: true;
  verdict: CalcTradeVerdict;
  reasons: string[];
  notional: number;
  qty: number;
  loss: number;
  win: number;
  winTp1Only: number;
  lossPctOfMargin: number;
  lossPctOfEquity: number | null;
  rr: number;
  rrTp1Only: number;
  breakevenWinRate: number;
  liqPrice: number;
  liqBeforeStop: boolean;
  riskBudget: number | null;
  maxMargin: number | null;
  entryLimit: number;
}

export interface CalcTradeErr {
  ok: false;
  errors: string[];
}

export type CalcTradeResult = CalcTradeOk | CalcTradeErr;

export type CalcTradeFn = (input: CalcTradeInput) => CalcTradeResult;

declare const calcTrade: CalcTradeFn;
export default calcTrade;
