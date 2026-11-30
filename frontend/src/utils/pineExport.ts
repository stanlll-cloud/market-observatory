import type { LangType, RiskGate } from '../types';

export interface PineExportParams {
  symbol: string;
  interval: string;
  side: 'bull' | 'bear';
  entryLow: number;
  entryHigh: number;
  stopLoss: number;
  t1: number;
  t2: number;
  maType?: 'ema' | 'sma';
  maFast?: number;
  maSlow?: number;
  riskGate?: RiskGate | null;
  sourceLabel?: string;
  lang?: LangType;
}

const REPO_URL = 'https://github.com/stanlll-cloud/market-observatory';

function escapePineStr(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function fmtNumForPine(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '0.0';
  if (v >= 1000) return Number(v.toFixed(2)).toString();
  if (v >= 1) return Number(v.toFixed(4)).toString();
  return Number(v.toFixed(6)).toString();
}

export function getPineFilename(symbol: string, interval: string, side: 'bull' | 'bear'): string {
  const safeSym = (symbol || 'ASSET').replace(/[^A-Za-z0-9_-]+/g, '_');
  const safeTf = (interval || '1h').replace(/[^A-Za-z0-9_-]+/g, '');
  const dir = side === 'bull' ? 'LONG' : 'SHORT';
  return `Observatory_${safeSym}_${safeTf}_${dir}.pine`;
}

export function generatePineScript(p: PineExportParams): string {
  const sideLabel = p.side === 'bull' ? 'long' : 'short';
  const verdictStr = p.riskGate
    ? p.riskGate.verdict === 'GO'
      ? 'GO'
      : p.riskGate.verdict === 'GO_SMALLER'
      ? 'GO SMALLER'
      : 'NO-GO'
    : 'GO';
  const reasonStr = p.riskGate
    ? p.riskGate.summary_en || p.riskGate.summary_zh
    : p.sourceLabel || 'Custom R:R Ruler';

  const entryLow = Math.min(p.entryLow, p.entryHigh);
  const entryHigh = Math.max(p.entryLow, p.entryHigh);
  const entryMid = (entryLow + entryHigh) / 2;
  const riskDist = Math.abs(entryMid - p.stopLoss);
  const rr1 = p.riskGate?.rr_t1 ?? (riskDist > 0 ? Number((Math.abs(p.t1 - entryMid) / riskDist).toFixed(2)) : 0);
  const rr2 = p.riskGate?.rr_t2 ?? (riskDist > 0 ? Number((Math.abs(p.t2 - entryMid) / riskDist).toFixed(2)) : 0);
  const maType = (p.maType || 'ema').toUpperCase() === 'SMA' ? 'SMA' : 'EMA';
  const maFast = Math.max(2, Math.round(p.maFast || 20));
  const maSlow = Math.max(3, Math.round(p.maSlow || 60));
  const dateUtc = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  return `//@version=6
// 观势 · Market Observatory Trade Plan & Hard Risk Gate
// Symbol: ${escapePineStr(p.symbol)} (${escapePineStr(p.interval.toUpperCase())}) | Exported: ${dateUtc}
// Open Source: ${REPO_URL}
indicator("观势 · Market Observatory Plan", overlay = true, max_boxes_count = 10, max_lines_count = 10, max_labels_count = 10)

// ---- Trade Plan Inputs (editable in Settings)
string iSymbol    = input.string("${escapePineStr(p.symbol)}", "Symbol")
string iTimeframe = input.string("${escapePineStr(p.interval.toUpperCase())}", "Source TF")
string iSide      = input.string("${sideLabel}", "Side", options = ["long", "short"])
string iVerdict   = input.string("${verdictStr}", "Risk Gate", options = ["GO", "GO SMALLER", "NO-GO"])
string iGateNote  = input.string("${escapePineStr(reasonStr)}", "Gate Reason")
float  iEntryLow  = input.float(${fmtNumForPine(entryLow)}, "Entry Zone Low", minval = 0.0)
float  iEntryHigh = input.float(${fmtNumForPine(entryHigh)}, "Entry Zone High", minval = 0.0)
float  iStop      = input.float(${fmtNumForPine(p.stopLoss)}, "Stop Loss (SL)", minval = 0.0)
float  iT1        = input.float(${fmtNumForPine(p.t1)}, "Target 1 (T1)", minval = 0.0)
float  iT2        = input.float(${fmtNumForPine(p.t2)}, "Target 2 (T2)", minval = 0.0)
int    iBarsRight = input.int(24, "Zone Width (bars)", minval = 5, maxval = 120)

// ---- CVD-Friendly 20 / 60 Moving Averages (Vivid Yellow 20 & White 60)
bool   iShowMa    = input.bool(true, "Show 20/60 Dual MA")
string iMaType    = input.string("${maType}", "MA Type", options = ["EMA", "SMA"])
int    iMaFastLen = input.int(${maFast}, "Fast MA (Yellow)", minval = 2)
int    iMaSlowLen = input.int(${maSlow}, "Slow MA (White)", minval = 3)

float maFastVal = iMaType == "SMA" ? ta.sma(close, iMaFastLen) : ta.ema(close, iMaFastLen)
float maSlowVal = iMaType == "SMA" ? ta.sma(close, iMaSlowLen) : ta.ema(close, iMaSlowLen)

plot(iShowMa ? maFastVal : na, "MA Fast (20)", color = color.new(#FACC15, 0), linewidth = 2)
plot(iShowMa ? maSlowVal : na, "MA Slow (60)", color = color.new(#F8FAFC, 0), linewidth = 2)

// ---- Colors & Derived Metrics
color cBull   = #00C47A
color cBear   = #DC2626
color cAmber  = #F59E0B
color cEntry  = #2563EB
color cBg     = color.new(#111827, 8)
color cText   = #F9FAFB
color cMuted  = #9CA3AF

bool  isLong    = iSide == "long"
float entryMid  = (iEntryLow + iEntryHigh) * 0.5
float riskDist  = math.abs(entryMid - iStop)
float rr1Calc   = riskDist > 0 ? math.abs(iT1 - entryMid) / riskDist : ${rr1.toFixed(2)}
float rr2Calc   = riskDist > 0 ? math.abs(iT2 - entryMid) / riskDist : ${rr2.toFixed(2)}
color cVerdict  = iVerdict == "GO" ? cBull : iVerdict == "GO SMALLER" ? cAmber : cBear
string sideTxt  = isLong ? "LONG / 多" : "SHORT / 空"

var box   bEntry = na
var box   bRisk  = na
var box   bRew   = na
var line  lMid   = na
var line  lT1    = na
var label lbT2   = na
var label lbT1   = na
var label lbEnt  = na
var label lbStop = na
var table hud    = table.new(position.top_right, 2, 7, bgcolor = cBg, border_width = 1, border_color = color.new(#374151, 30))

if barstate.islast and entryMid > 0 and iStop > 0
    if not na(bEntry)
        box.delete(bEntry)
    if not na(bRisk)
        box.delete(bRisk)
    if not na(bRew)
        box.delete(bRew)
    if not na(lMid)
        line.delete(lMid)
    if not na(lT1)
        line.delete(lT1)
    if not na(lbT2)
        label.delete(lbT2)
    if not na(lbT1)
        label.delete(lbT1)
    if not na(lbEnt)
        label.delete(lbEnt)
    if not na(lbStop)
        label.delete(lbStop)

    int x1 = bar_index
    int x2 = bar_index + iBarsRight

    float eTop = math.max(iEntryLow, iEntryHigh)
    float eBot = math.min(iEntryLow, iEntryHigh)
    bEntry := box.new(x1, eTop, x2, eBot, xloc = xloc.bar_index, border_color = color.new(cEntry, 20), bgcolor = color.new(cEntry, 84))
    bRisk  := box.new(x1, math.max(entryMid, iStop), x2, math.min(entryMid, iStop), xloc = xloc.bar_index, border_color = color.new(cBear, 25), bgcolor = color.new(cBear, 86))
    bRew   := box.new(x1, math.max(entryMid, iT2), x2, math.min(entryMid, iT2), xloc = xloc.bar_index, border_color = color.new(cBull, 25), bgcolor = color.new(cBull, 88))

    lMid := line.new(x1, entryMid, x2, entryMid, xloc = xloc.bar_index, color = cEntry, style = line.style_dashed, width = 1)
    lT1  := line.new(x1, iT1, x2, iT1, xloc = xloc.bar_index, color = color.new(cBull, 15), style = line.style_dotted, width = 2)

    lbT2   := label.new(x2, iT2, "T2 " + str.tostring(iT2, format.mintick), xloc = xloc.bar_index, style = label.style_label_left, color = cBull, textcolor = #052E16, size = size.small)
    lbT1   := label.new(x2, iT1, "T1 " + str.tostring(iT1, format.mintick), xloc = xloc.bar_index, style = label.style_label_left, color = color.new(cBull, 15), textcolor = #052E16, size = size.small)
    lbEnt  := label.new(x2, entryMid, "Entry " + str.tostring(entryMid, format.mintick), xloc = xloc.bar_index, style = label.style_label_left, color = cEntry, textcolor = color.white, size = size.small)
    lbStop := label.new(x2, iStop, "SL " + str.tostring(iStop, format.mintick), xloc = xloc.bar_index, style = label.style_label_left, color = cBear, textcolor = color.white, size = size.small)

    // Top-right Risk Gate & Observatory HUD
    table.cell(hud, 0, 0, "观势 · Market Observatory (" + iSymbol + " · " + iTimeframe + ")", text_color = cText, text_size = size.small, bgcolor = color.new(#1F2937, 0), text_halign = text.align_left)
    table.merge_cells(hud, 0, 0, 1, 0)

    table.cell(hud, 0, 1, sideTxt, text_color = isLong ? cBull : cBear, text_size = size.small, text_halign = text.align_left)
    table.cell(hud, 1, 1, "Gate: " + iVerdict, text_color = color.white, bgcolor = cVerdict, text_size = size.small, text_halign = text.align_right)

    table.cell(hud, 0, 2, "Entry", text_color = cMuted, text_size = size.small, text_halign = text.align_left)
    table.cell(hud, 1, 2, str.tostring(iEntryLow, format.mintick) + " - " + str.tostring(iEntryHigh, format.mintick), text_color = cText, text_size = size.small, text_halign = text.align_right)

    table.cell(hud, 0, 3, "Stop (SL)", text_color = cMuted, text_size = size.small, text_halign = text.align_left)
    table.cell(hud, 1, 3, str.tostring(iStop, format.mintick), text_color = cBear, text_size = size.small, text_halign = text.align_right)

    table.cell(hud, 0, 4, "T1 / T2", text_color = cMuted, text_size = size.small, text_halign = text.align_left)
    table.cell(hud, 1, 4, str.tostring(iT1, format.mintick) + " / " + str.tostring(iT2, format.mintick), text_color = cBull, text_size = size.small, text_halign = text.align_right)

    table.cell(hud, 0, 5, "R:R (T1 / T2)", text_color = cMuted, text_size = size.small, text_halign = text.align_left)
    table.cell(hud, 1, 5, str.tostring(rr1Calc, "#.##") + ":1 / " + str.tostring(rr2Calc, "#.##") + ":1  |  " + iGateNote, text_color = cText, text_size = size.tiny, text_halign = text.align_right)

    table.cell(hud, 0, 6, "github.com/stanlll-cloud/market-observatory", text_color = #FACC15, text_size = size.tiny, bgcolor = color.new(#1F2937, 0), text_halign = text.align_center)
    table.merge_cells(hud, 0, 6, 1, 6)
`;
}
