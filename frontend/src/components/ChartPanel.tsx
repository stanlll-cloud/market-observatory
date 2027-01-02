import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  HistogramSeries,
  createSeriesMarkers,
  ColorType,
  LineStyle,
  TickMarkType,
  type IChartApi,
  type ISeriesApi,
  type IPriceLine,
  type UTCTimestamp,
  type Logical,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts';
import { computeBollinger, computeEma, computeSma } from '../utils/indicators';
import type {
  AnalyzeResponse,
  Candle,
  DerivativesFlowResponse,
  LayerToggles,
  LangType,
  ManualChannel,
  ManualChannelPoint,
  MeasurePoint,
  PaperTradePosition,
  PriceAlertItem,
  RrToolState,
  TradePlan,
  UserPositionLine,
} from '../types';

const INTERVAL_STEP_SEC: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
};

function fmtBarClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const mmss = `${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  if (d > 0) return `${d}d ${String(h).padStart(2, '0')}:${mmss}`;
  if (h > 0) return `${String(h).padStart(2, '0')}:${mmss}`;
  return mmss;
}

export type CalcPickField = 'entry' | 'stop' | 'tp1' | 'tp2';

interface ChartPanelProps {
  data: AnalyzeResponse | null;
  interval: string;
  layers: LayerToggles;
  lang: LangType;
  activePlanSide: 'bull' | 'bear';
  onChangePlanSide: (side: 'bull' | 'bear') => void;
  chartExpanded?: boolean;
  onToggleExpand?: () => void;
  loading?: boolean;
  alerts?: PriceAlertItem[];
  pickAlertMode?: boolean;
  onPickAlertPrice?: (price: number) => void;
  calcPickField?: CalcPickField | null;
  onPickCalcPrice?: (price: number) => void;
  onCancelCalcPick?: () => void;
  manualChannel?: ManualChannel | null;
  channelDrawMode?: boolean;
  channelDrawPts?: ManualChannelPoint[];
  onPickChannelPoint?: (pt: ManualChannelPoint) => void;
  onCancelChannelDraw?: () => void;
  onClearManualChannel?: () => void;
  paperPosition?: PaperTradePosition | null;
  compact?: boolean;
  visible?: boolean;
  layoutKey?: string;
  compareCandles?: Candle[];
  compareSymbol?: string;
  rrTool?: RrToolState;
  onPickRrPrice?: (price: number) => void;
  measureMode?: boolean;
  measurePts?: MeasurePoint[];
  onPickMeasurePoint?: (pt: MeasurePoint) => void;
  onClearMeasure?: () => void;
  onToggleLayer?: (key: keyof LayerToggles) => void;
  onOpenIndicators?: () => void;
  onExportPine?: (side: 'bull' | 'bear') => void;
  liqOverlay?: {
    upper?: { price: number; label: string } | null;
    lower?: { price: number; label: string } | null;
  } | null;
  userPosition?: UserPositionLine | null;
  derivData?: DerivativesFlowResponse | null;
}

/** Isolated 1s timer leaf so main K-line ChartPanel NEVER re-renders every second */
const BarCloseTimer: React.FC<{
  lastTime?: number;
  stepSec: number;
  isUs: boolean;
  lang: LangType;
}> = memo(({ lastTime, stepSec, isUs, lang }) => {
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (!lastTime) return null;
  const rem = lastTime + stepSec - nowSec;
  const text =
    rem > 0 && rem <= stepSec
      ? `⏱️ ${lang === 'zh' ? '收线' : 'Bar'} ${fmtBarClock(rem)}`
      : `⏱️ ${lang === 'zh' ? (isUs ? '休市/已定型' : '新Bar待成') : 'Closed'}`;

  return (
    <span className="bar-countdown-pill" title={lang === 'zh' ? '当前周期K线收线倒计时' : 'Current bar close countdown'}>
      {text}
    </span>
  );
});

const fmtPrice = (v: number) => {
  if (!v) return '0.00';
  if (v >= 1000) return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (v >= 1) return v.toFixed(2);
  return v.toFixed(4);
};

interface RangePreset {
  key: string;
  labelZh: string;
  labelEn: string;
  days: number | 'ALL';
}

const getRangePresets = (iv: string): RangePreset[] => {
  if (iv === '1w') {
    return [
      { key: '1y', labelZh: '1Y', labelEn: '1Y', days: 365 },
      { key: '3y', labelZh: '3Y', labelEn: '3Y', days: 1095 },
      { key: '5y', labelZh: '5Y', labelEn: '5Y', days: 1825 },
      { key: 'all', labelZh: '全部', labelEn: 'All', days: 'ALL' },
    ];
  }
  if (iv === '1d') {
    return [
      { key: '6m', labelZh: '6M', labelEn: '6M', days: 180 },
      { key: '1y', labelZh: '1Y', labelEn: '1Y', days: 365 },
      { key: '3y', labelZh: '3Y', labelEn: '3Y', days: 1095 },
      { key: 'all', labelZh: '全部', labelEn: 'All', days: 'ALL' },
    ];
  }
  if (iv === '4h' || iv === '1h') {
    return [
      { key: '1m', labelZh: '1M', labelEn: '1M', days: 30 },
      { key: '3m', labelZh: '3M', labelEn: '3M', days: 90 },
      { key: '6m', labelZh: '6M', labelEn: '6M', days: 180 },
      { key: 'all', labelZh: '全部', labelEn: 'All', days: 'ALL' },
    ];
  }
  return [
    { key: '3d', labelZh: '3D', labelEn: '3D', days: 3 },
    { key: '1w', labelZh: '1W', labelEn: '1W', days: 7 },
    { key: '1m', labelZh: '1M', labelEn: '1M', days: 30 },
    { key: 'all', labelZh: '全部', labelEn: 'All', days: 'ALL' },
  ];
};

const getDefaultVisibleBars = (iv: string): number => {
  if (iv === '1w') return 260;
  if (iv === '1d') return 160;
  return 120;
};

const ChartPanelInner: React.FC<ChartPanelProps> = ({
  data,
  interval,
  layers,
  lang,
  activePlanSide,
  onChangePlanSide,
  chartExpanded = false,
  onToggleExpand,
  loading = false,
  alerts = [],
  pickAlertMode = false,
  onPickAlertPrice,
  calcPickField = null,
  onPickCalcPrice,
  onCancelCalcPick,
  manualChannel = null,
  channelDrawMode = false,
  channelDrawPts = [],
  onPickChannelPoint,
  onCancelChannelDraw,
  onClearManualChannel,
  paperPosition = null,
  compact = false,
  visible = true,
  layoutKey = '',
  compareCandles,
  compareSymbol = '',
  rrTool,
  onPickRrPrice,
  measureMode = false,
  measurePts = [],
  onPickMeasurePoint,
  onClearMeasure,
  onToggleLayer,
  onOpenIndicators,
  onExportPine,
  liqOverlay = null,
  userPosition = null,
  derivData = null,
}) => {
  const [subChartMode, setSubChartMode] = useState<'oi' | 'macd'>('macd');
  const userToggledSubRef = useRef<boolean>(false);
  useEffect(() => {
    if (userToggledSubRef.current) return;
    if (data?.meta.market === 'crypto' && derivData?.oi?.series?.length) {
      setSubChartMode('oi');
    } else if (data?.meta.market && data.meta.market !== 'crypto') {
      setSubChartMode('macd');
    }
  }, [data?.meta.market, derivData?.oi?.series?.length]);
  const mainContainerRef = useRef<HTMLDivElement>(null);
  const hudCanvasRef = useRef<HTMLCanvasElement>(null);
  const macdContainerRef = useRef<HTMLDivElement>(null);
  const mainChartRef = useRef<IChartApi | null>(null);
  const macdChartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const alertLinesRef = useRef<IPriceLine[]>([]);

  const pickAlertModeRef = useRef<boolean>(false);
  const onPickAlertPriceRef = useRef(onPickAlertPrice);
  pickAlertModeRef.current = pickAlertMode;
  onPickAlertPriceRef.current = onPickAlertPrice;

  const calcPickFieldRef = useRef<CalcPickField | null>(null);
  const onPickCalcPriceRef = useRef(onPickCalcPrice);
  calcPickFieldRef.current = calcPickField;
  onPickCalcPriceRef.current = onPickCalcPrice;

  const channelDrawModeRef = useRef<boolean>(false);
  const onPickChannelPointRef = useRef(onPickChannelPoint);
  const channelHoverRef = useRef<{ logical: number; price: number } | null>(null);
  channelDrawModeRef.current = channelDrawMode;
  onPickChannelPointRef.current = onPickChannelPoint;

  const staticSnapRef = useRef<number[]>([]);
  const dynamicSnapRef = useRef<number[]>([]);

  const rrPickRef = useRef<'entry' | 'stop' | 'target' | null>(null);
  const onPickRrRef = useRef(onPickRrPrice);
  rrPickRef.current = rrTool?.pickField || null;
  onPickRrRef.current = onPickRrPrice;

  const measureModeRef = useRef<boolean>(false);
  const onPickMeasureRef = useRef(onPickMeasurePoint);
  measureModeRef.current = measureMode;
  onPickMeasureRef.current = onPickMeasurePoint;

  const candlesRef = useRef<Candle[]>([]);
  candlesRef.current = data?.candles || [];
  const intervalRef = useRef<string>(interval);
  intervalRef.current = interval;

  const shiftDownRef = useRef<boolean>(false);
  const [shiftHeld, setShiftHeld] = useState<boolean>(false);
  const [activeRangeKey, setActiveRangeKey] = useState<string>('');
  const [vpvrNoteCollapsed, setVpvrNoteCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('obs_vpvr_note_collapsed') !== '0';
    } catch {
      return true;
    }
  });
  const [maxRiskUsd, setMaxRiskUsd] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem('obs_plan_risk_usd'));
      return Number.isFinite(v) && v > 0 ? v : 100;
    } catch {
      return 100;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('obs_plan_risk_usd', String(maxRiskUsd));
    } catch {
      // ignore
    }
  }, [maxRiskUsd]);

  const prevChartKeyRef = useRef<string>('');
  const prevStructSigRef = useRef<string>('');
  const prevLayersKeyRef = useRef<string>('');
  const prevPlanSideRef = useRef<string>('');
  const prevCompareRef = useRef<string>('');
  const isRebuildingRef = useRef<boolean>(false);
  const activePaneRef = useRef<'main' | 'sub'>('main');

  const ohlcTimeRef = useRef<HTMLSpanElement>(null);
  const ohlcOpenRef = useRef<HTMLElement>(null);
  const ohlcHighRef = useRef<HTMLElement>(null);
  const ohlcLowRef = useRef<HTMLElement>(null);
  const ohlcCloseRef = useRef<HTMLElement>(null);

  const writeOhlcDom = useCallback(
    (unixSec: number, bar: { open: number; high: number; low: number; close: number }) => {
      if (ohlcTimeRef.current) {
        ohlcTimeRef.current.textContent = new Date(unixSec * 1000).toLocaleString('zh-CN', {
          hour12: false,
        });
      }
      if (ohlcOpenRef.current) ohlcOpenRef.current.textContent = fmtPrice(bar.open);
      if (ohlcHighRef.current) ohlcHighRef.current.textContent = fmtPrice(bar.high);
      if (ohlcLowRef.current) ohlcLowRef.current.textContent = fmtPrice(bar.low);
      if (ohlcCloseRef.current) ohlcCloseRef.current.textContent = fmtPrice(bar.close);
    },
    []
  );

  // Re-sync container dimensions instantaneously on tab switch, dual-chart toggle, or MACD visibility change
  useEffect(() => {
    if (!visible) return;
    const syncSize = () => {
      if (
        mainChartRef.current &&
        mainContainerRef.current &&
        mainContainerRef.current.clientWidth > 0 &&
        mainContainerRef.current.clientHeight > 0
      ) {
        mainChartRef.current.applyOptions({
          width: mainContainerRef.current.clientWidth,
          height: mainContainerRef.current.clientHeight,
        });
        if (mainContainerRef.current.clientWidth < 520) {
          setPlanCollapsed(true);
        }
      }
      if (
        macdChartRef.current &&
        macdContainerRef.current &&
        macdContainerRef.current.clientWidth > 0 &&
        macdContainerRef.current.clientHeight > 0
      ) {
        macdChartRef.current.applyOptions({
          width: macdContainerRef.current.clientWidth,
          height: macdContainerRef.current.clientHeight,
        });
      }
    };
    const raf1 = window.requestAnimationFrame(syncSize);
    const raf2 = window.setTimeout(syncSize, 60);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.clearTimeout(raf2);
    };
  }, [visible, layoutKey, layers.macd]);

  const [planCollapsed, setPlanCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && (window.innerWidth <= 960 || compact)
  );

  useEffect(() => {
    if (!mainContainerRef.current || !macdContainerRef.current) return;

    const commonLayout = {
      background: { type: ColorType.Solid, color: '#FCF9F2' },
      textColor: '#5F5C55',
      fontFamily: "'SF Mono', 'JetBrains Mono', Menlo, monospace",
      fontSize: 11,
    };

    const fmtCrosshairTime = (t: Time) => {
      if (typeof t !== 'number') return String(t);
      const d = new Date(t * 1000);
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${m}/${day} ${hh}:${mm}`;
    };

    const fmtTickMark = (t: Time, tickMarkType: TickMarkType) => {
      if (typeof t !== 'number') return String(t);
      const d = new Date(t * 1000);
      if (tickMarkType === TickMarkType.Year) return `${d.getFullYear()}年`;
      if (tickMarkType === TickMarkType.Month) return `${d.getMonth() + 1}月`;
      if (tickMarkType === TickMarkType.DayOfMonth) return `${d.getMonth() + 1}/${d.getDate()}`;
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    };

    const mainChart = createChart(mainContainerRef.current, {
      layout: commonLayout,
      localization: {
        timeFormatter: fmtCrosshairTime,
      },
      grid: {
        vertLines: { color: 'rgba(28, 28, 30, 0.055)' },
        horzLines: { color: 'rgba(28, 28, 30, 0.055)' },
      },
      crosshair: {
        vertLine: { color: 'rgba(240, 92, 0, 0.45)', width: 1, style: LineStyle.Dashed },
        horzLine: { color: 'rgba(240, 92, 0, 0.45)', width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: '#E5DEC9',
        scaleMargins: { top: 0.08, bottom: 0.08 },
        autoScale: true,
      },
      timeScale: {
        borderColor: '#E5DEC9',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: typeof window !== 'undefined' && window.innerWidth <= 540 ? 6 : 16,
        minBarSpacing: 1.5,
        tickMarkFormatter: fmtTickMark,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
        mouseWheel: true,
        pinch: true,
      },
    });

    const macdChart = createChart(macdContainerRef.current, {
      layout: commonLayout,
      localization: {
        timeFormatter: fmtCrosshairTime,
      },
      grid: {
        vertLines: { color: 'rgba(28, 28, 30, 0.045)' },
        horzLines: { color: 'rgba(28, 28, 30, 0.045)' },
      },
      rightPriceScale: {
        borderColor: '#E5DEC9',
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: '#E5DEC9',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: typeof window !== 'undefined' && window.innerWidth <= 540 ? 6 : 16,
        minBarSpacing: 1.5,
        tickMarkFormatter: fmtTickMark,
      },
    });

    mainChartRef.current = mainChart;
    macdChartRef.current = macdChart;

    // Single zero-allocation DOM crosshair listener (never triggers React state re-renders on hover)
    mainChart.subscribeCrosshairMove((param) => {
      if (!param.time || !candleSeriesRef.current) return;
      const bar = param.seriesData.get(candleSeriesRef.current) as
        | { open: number; high: number; low: number; close: number }
        | undefined;
      if (bar) {
        writeOhlcDom(param.time as number, bar);
      }
    });

    mainChart.subscribeClick((param) => {
      if (!param?.point || !candleSeriesRef.current) return;
      const p = candleSeriesRef.current.coordinateToPrice(param.point.y);
      if (typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return;
      const rounded = p >= 100 ? Number(p.toFixed(2)) : p >= 1 ? Number(p.toFixed(3)) : Number(p.toFixed(4));

      if (pickAlertModeRef.current && onPickAlertPriceRef.current) {
        onPickAlertPriceRef.current(rounded);
        return;
      }
      if (rrPickRef.current && onPickRrRef.current) {
        onPickRrRef.current(rounded);
        return;
      }
      if (calcPickFieldRef.current && onPickCalcPriceRef.current) {
        onPickCalcPriceRef.current(rounded);
        return;
      }
      if (channelDrawModeRef.current && onPickChannelPointRef.current) {
        const list = candlesRef.current;
        if (!list.length) return;
        const lastIdx = list.length - 1;
        const lastBar = list[lastIdx];
        const barStep =
          list.length >= 2
            ? Math.max(60, lastBar.time - list[lastIdx - 1].time)
            : INTERVAL_STEP_SEC[intervalRef.current] || 3600;
        let ptTime: number;
        if (typeof param.time === 'number' && Number.isFinite(param.time)) {
          ptTime = param.time;
        } else if (typeof param.logical === 'number' && Number.isFinite(param.logical)) {
          const lIdx = Math.round(param.logical);
          if (lIdx >= 0 && lIdx <= lastIdx) {
            ptTime = list[lIdx].time;
          } else {
            ptTime = Math.round(lastBar.time + (param.logical - lastIdx) * barStep);
          }
        } else {
          ptTime = lastBar.time;
        }
        onPickChannelPointRef.current({ time: ptTime, price: rounded });
        return;
      }
      if ((measureModeRef.current || shiftDownRef.current) && onPickMeasureRef.current) {
        const list = candlesRef.current;
        if (!list.length) return;
        const idx =
          typeof param.logical === 'number'
            ? Math.max(0, Math.min(list.length - 1, Math.round(param.logical)))
            : list.length - 1;
        const bar = list[idx];
        onPickMeasureRef.current({
          time: Number(param.time || bar.time),
          price: rounded,
          index: idx,
        });
      }
    });

    // Sync time scales with pane-ownership & rebuild guard (prevents clamped sub-chart echoing back to main chart)
    const mainEl = mainContainerRef.current;
    const macdEl = macdContainerRef.current;
    const setMainActive = () => {
      activePaneRef.current = 'main';
    };
    const setSubActive = () => {
      activePaneRef.current = 'sub';
    };
    mainEl.addEventListener('pointerenter', setMainActive, { passive: true });
    mainEl.addEventListener('pointerdown', setMainActive, { capture: true, passive: true });
    mainEl.addEventListener('wheel', setMainActive, { capture: true, passive: true });
    mainEl.addEventListener('touchstart', setMainActive, { capture: true, passive: true });

    let axisDown: { x: number; y: number; t: number } | null = null;
    const onAxisPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      axisDown = { x: e.clientX, y: e.clientY, t: Date.now() };
    };
    const onAxisPointerUp = (e: PointerEvent) => {
      const start = axisDown;
      axisDown = null;
      if (!start || !calcPickFieldRef.current || !onPickCalcPriceRef.current || !candleSeriesRef.current) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5 || Date.now() - start.t >= 500) return;
      const rect = mainEl.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const axisW = Math.max(48, mainChart.priceScale('right').width());
      if (relX < rect.width - axisW || relX > rect.width || relY < 0 || relY > rect.height) return;

      const series = candleSeriesRef.current;
      const allSnaps = [...staticSnapRef.current, ...dynamicSnapRef.current];
      let bestPrice: number | null = null;
      let bestDist = 7.01;
      for (const lvl of allSnaps) {
        if (!(lvl > 0) || !Number.isFinite(lvl)) continue;
        const coord = series.priceToCoordinate(lvl);
        if (coord === null || !Number.isFinite(coord)) continue;
        const dist = Math.abs(coord - relY);
        if (dist < bestDist) {
          bestDist = dist;
          bestPrice = lvl;
        }
      }
      let finalPrice = bestPrice;
      if (finalPrice === null) {
        const p = series.coordinateToPrice(relY);
        if (typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return;
        finalPrice = p >= 100 ? Number(p.toFixed(2)) : p >= 1 ? Number(p.toFixed(3)) : Number(p.toFixed(4));
      } else {
        finalPrice =
          finalPrice >= 100
            ? Number(finalPrice.toFixed(2))
            : finalPrice >= 1
            ? Number(finalPrice.toFixed(3))
            : Number(finalPrice.toFixed(4));
      }
      onPickCalcPriceRef.current(finalPrice);
    };
    const onAxisPointerCancel = () => {
      axisDown = null;
    };
    mainEl.addEventListener('pointerdown', onAxisPointerDown);
    mainEl.addEventListener('pointerup', onAxisPointerUp);
    mainEl.addEventListener('pointercancel', onAxisPointerCancel);
    macdEl.addEventListener('pointerenter', setSubActive, { passive: true });
    macdEl.addEventListener('pointerdown', setSubActive, { capture: true, passive: true });
    macdEl.addEventListener('wheel', setSubActive, { capture: true, passive: true });
    macdEl.addEventListener('touchstart', setSubActive, { capture: true, passive: true });

    mainChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (isRebuildingRef.current || !range || activePaneRef.current === 'sub') return;
      try {
        macdChart.timeScale().setVisibleLogicalRange(range);
      } catch {
        // ignore transient range errors
      }
    });
    macdChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (isRebuildingRef.current || !range || activePaneRef.current !== 'sub') return;
      try {
        mainChart.timeScale().setVisibleLogicalRange(range);
      } catch {
        // ignore transient range errors
      }
    });

    const ro = new ResizeObserver(() => {
      if (
        mainContainerRef.current &&
        mainContainerRef.current.clientWidth > 0 &&
        mainContainerRef.current.clientHeight > 0
      ) {
        mainChart.applyOptions({
          width: mainContainerRef.current.clientWidth,
          height: mainContainerRef.current.clientHeight,
        });
      }
      if (
        macdContainerRef.current &&
        macdContainerRef.current.clientWidth > 0 &&
        macdContainerRef.current.clientHeight > 0
      ) {
        macdChart.applyOptions({
          width: macdContainerRef.current.clientWidth,
          height: macdContainerRef.current.clientHeight,
        });
      }
    });
    ro.observe(mainEl);
    ro.observe(macdEl);

    return () => {
      mainEl.removeEventListener('pointerenter', setMainActive);
      mainEl.removeEventListener('pointerdown', setMainActive, { capture: true });
      mainEl.removeEventListener('wheel', setMainActive, { capture: true });
      mainEl.removeEventListener('touchstart', setMainActive, { capture: true });
      mainEl.removeEventListener('pointerdown', onAxisPointerDown);
      mainEl.removeEventListener('pointerup', onAxisPointerUp);
      mainEl.removeEventListener('pointercancel', onAxisPointerCancel);
      macdEl.removeEventListener('pointerenter', setSubActive);
      macdEl.removeEventListener('pointerdown', setSubActive, { capture: true });
      macdEl.removeEventListener('wheel', setSubActive, { capture: true });
      macdEl.removeEventListener('touchstart', setSubActive, { capture: true });
      ro.disconnect();
      mainChart.remove();
      macdChart.remove();
      mainChartRef.current = null;
      macdChartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mainChart = mainChartRef.current;
    const macdChart = macdChartRef.current;
    if (!mainChart || !macdChart || !data || !data.candles.length) return;
    if (data.meta.interval && data.meta.interval !== interval) return;

    const chartKey = `${data.meta.market || ''}_${data.meta.symbol}_${data.meta.interval || interval}`;
    const layersKey = JSON.stringify(layers);
    const compareKey = layers.compare && compareCandles?.length ? `${compareSymbol}:${compareCandles.length}:${compareCandles[compareCandles.length - 1].close}` : '';
    const isSameChart = chartKey === prevChartKeyRef.current;
    const dec = data.analysis.decision;
    const effSide: 'bull' | 'bear' = activePlanSide;
    const isCounterTrend = Boolean(
      dec &&
      ((effSide === 'bull' && (dec.permission === 'SHORT_ONLY' || dec.permission === 'NONE')) ||
        (effSide === 'bear' && (dec.permission === 'LONG_ONLY' || dec.permission === 'NONE')))
    );
    const isPreviewPlan = isCounterTrend || (dec ? dec.plan_status === 'preview' : false);
    const planSig = effSide === 'bull' ? data.analysis.plans?.bull_plan : data.analysis.plans?.bear_plan;
    const oiSig = subChartMode === 'oi' ? `${derivData?.oi?.series?.length || 0}:${derivData?.oi?.oi_usd || 0}` : 'macd';
    const userPosSig = userPosition ? `${userPosition.side}:${userPosition.entry}:${userPosition.stop || 0}:${userPosition.tp || 0}` : 'none';
    const structSig = [
      data.candles.length,
      data.candles[data.candles.length - 1]?.time ?? 0,
      data.analysis.dual_ma?.ma_type ?? '',
      data.analysis.dual_ma?.fast_period ?? 0,
      data.analysis.dual_ma?.slow_period ?? 0,
      data.analysis.dual_ma?.fast_line?.length ?? 0,
      data.analysis.signals?.length ?? 0,
      data.analysis.fvg_zones?.length ?? 0,
      data.analysis.absorption?.length ?? 0,
      effSide,
      isCounterTrend ? 'ctr' : 'ok',
      isPreviewPlan ? 'prev' : 'act',
      planSig?.entry_low ?? 0,
      planSig?.stop_loss ?? 0,
      planSig?.t1 ?? 0,
      planSig?.t2 ?? 0,
      userPosSig,
      oiSig,
    ].join(':');

    // Fast path: live tick OR silent 45s poll when structural signature didn't change -> update last candle in place!
    if (
      isSameChart &&
      candleSeriesRef.current &&
      structSig === prevStructSigRef.current &&
      layersKey === prevLayersKeyRef.current &&
      activePlanSide === prevPlanSideRef.current &&
      compareKey === prevCompareRef.current
    ) {
      const lastC = data.candles[data.candles.length - 1];
      candleSeriesRef.current.update({
        time: lastC.time as UTCTimestamp,
        open: lastC.open,
        high: lastC.high,
        low: lastC.low,
        close: lastC.close,
      });
      writeOhlcDom(lastC.time, lastC);
      return;
    }

    // Save current zoom & scroll range before rebuilding series on same chart
    const savedRange = isSameChart ? mainChart.timeScale().getVisibleLogicalRange() : null;
    if (!isSameChart) {
      setActiveRangeKey(interval === '1w' && data.candles.length >= 250 ? '5y' : '');
    }

    prevChartKeyRef.current = chartKey;
    prevStructSigRef.current = structSig;
    prevLayersKeyRef.current = layersKey;
    prevPlanSideRef.current = activePlanSide;
    prevCompareRef.current = compareKey;

    const clearChart = (c: IChartApi) => {
      const panes = c.panes();
      for (const p of panes) {
        for (const s of [...p.getSeries()]) {
          c.removeSeries(s);
        }
      }
    };
    isRebuildingRef.current = true;
    try {
    alertLinesRef.current = [];
    clearChart(mainChart);
    clearChart(macdChart);

    // 0.5 Volume Histogram in bottom 20% of main chart (zero obstruction to price action)
    if (layers.volume) {
      const volSeries = mainChart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol',
        priceLineVisible: false,
        lastValueVisible: false,
      });
      mainChart.priceScale('vol').applyOptions({
        scaleMargins: { top: 0.80, bottom: 0 },
      });
      volSeries.setData(
        data.candles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume || 0,
          color: c.close >= c.open ? 'rgba(185, 28, 28, 0.28)' : 'rgba(0, 196, 122, 0.34)',
        }))
      );
    }

    // 1. Candlesticks (色弱友好高明度分离：深红涨 #B91C1C / 亮翠绿跌 #00C47A)
    const candleSeries = mainChart.addSeries(CandlestickSeries, {
      upColor: '#B91C1C',
      downColor: '#00C47A',
      borderUpColor: '#B91C1C',
      borderDownColor: '#00C47A',
      wickUpColor: '#B91C1C',
      wickDownColor: '#00C47A',
    });
    candleSeriesRef.current = candleSeries;

    const candleData = data.candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    candleSeries.setData(candleData);

    const lastC = data.candles[data.candles.length - 1];
    writeOhlcDom(lastC.time, lastC);

    // 1.4 Standard MA Library Lines (MA5 / 10 / 20 / 60 / 120 / 200 — 0ms instant client computation)
    const stdMaDefs: Array<{ on: boolean; period: number; color: string; width: 1 | 2 }> = [
      { on: layers.ma5, period: 5, color: '#2563EB', width: 1 },
      { on: layers.ma10, period: 10, color: '#D97706', width: 1 },
      { on: layers.ma20, period: 20, color: '#0D9488', width: 1 },
      { on: layers.ma60, period: 60, color: '#9333EA', width: 2 },
      { on: layers.ma120, period: 120, color: '#4F46E5', width: 2 },
      { on: layers.ma200, period: 200, color: '#BE123C', width: 2 },
    ];
    for (const def of stdMaDefs) {
      if (!def.on) continue;
      const pts = computeSma(data.candles, def.period);
      if (!pts.length) continue;
      const s = mainChart.addSeries(LineSeries, {
        color: def.color,
        lineWidth: def.width,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false,
      });
      s.setData(pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }

    // 1.45 Bollinger Bands (20, 2)
    if (layers.boll) {
      const bb = computeBollinger(data.candles, 20, 2);
      if (bb.upper.length) {
        const bbUpper = mainChart.addSeries(LineSeries, {
          color: '#0284C7',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        bbUpper.setData(bb.upper.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));

        const bbMid = mainChart.addSeries(LineSeries, {
          color: 'rgba(2, 132, 199, 0.72)',
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        bbMid.setData(bb.mid.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));

        const bbLower = mainChart.addSeries(LineSeries, {
          color: '#0284C7',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        bbLower.setData(bb.lower.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      }
    }

    // 1.6 Bull Market Support Band (牛熊20带: EMA20 + MA20/SMA20)
    if (layers.bull_band && data.analysis.bull_band && data.analysis.bull_band.ema_line.length > 0) {
      const emaBandSeries = mainChart.addSeries(LineSeries, {
        color: '#D93829',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
      });
      emaBandSeries.setData(
        data.analysis.bull_band.ema_line.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );

      const smaBandSeries = mainChart.addSeries(LineSeries, {
        color: '#0E8F5B',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
      });
      smaBandSeries.setData(
        data.analysis.bull_band.sma_line.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
    }

    // 1.7 Institutional VWAP Line (#1D4ED8)
    if (layers.vwap && data.analysis.vwap && data.analysis.vwap.line.length > 0) {
      const vwapSeries = mainChart.addSeries(LineSeries, {
        color: '#1D4ED8',
        lineWidth: 2,
        lineStyle: LineStyle.Dotted,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: false,
      });
      vwapSeries.setData(
        data.analysis.vwap.line.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        }))
      );
    }

    // 1.8 TradingView Benchmark Compare Overlay (紫色虚线叠加 BTC / QQQ)
    if (layers.compare && compareCandles && compareCandles.length > 10 && data.candles.length > 10) {
      const cmpSorted = [...compareCandles].sort((a, b) => a.time - b.time);
      const startIdx = Math.max(0, data.candles.length - 120);
      let cmpPtr = 0;
      let baseMain = 0;
      let baseCmp = 0;
      const rebasedPts: { time: UTCTimestamp; value: number }[] = [];

      for (let i = startIdx; i < data.candles.length; i++) {
        const bar = data.candles[i];
        while (cmpPtr + 1 < cmpSorted.length && cmpSorted[cmpPtr + 1].time <= bar.time) {
          cmpPtr++;
        }
        const cmpBar = cmpSorted[cmpPtr];
        if (!cmpBar || Math.abs(cmpBar.time - bar.time) > 172800) continue;
        if (!baseMain) {
          baseMain = bar.close;
          baseCmp = cmpBar.close;
        }
        if (baseMain > 0 && baseCmp > 0) {
          rebasedPts.push({
            time: bar.time as UTCTimestamp,
            value: (cmpBar.close / baseCmp) * baseMain,
          });
        }
      }

      if (rebasedPts.length >= 2) {
        const cmpSeries = mainChart.addSeries(LineSeries, {
          color: '#7E22CE',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: true,
          crosshairMarkerVisible: false,
          title: `对比 ${compareSymbol}`,
        });
        cmpSeries.setData(rebasedPts);
      }
    }

    // 2. Strokes (笔: 紫红细线，与均线彻底区分)
    if (layers.strokes && data.analysis.strokes.length > 0) {
      const strokeSeries = mainChart.addSeries(LineSeries, {
        color: '#BE185D',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const pts: { time: UTCTimestamp; value: number }[] = [];
      data.analysis.strokes.forEach((s, idx) => {
        if (idx === 0) {
          pts.push({ time: s.start_time as UTCTimestamp, value: s.start_price });
        }
        pts.push({ time: s.end_time as UTCTimestamp, value: s.end_price });
      });
      // Deduplicate strictly increasing timestamps
      const uniq: { time: UTCTimestamp; value: number }[] = [];
      for (const p of pts) {
        if (!uniq.length || p.time > uniq[uniq.length - 1].time) {
          uniq.push(p);
        }
      }
      strokeSeries.setData(uniq);
    }

    // 3. Segments (线段: 浅灰蓝虚线)
    if (layers.segments && data.analysis.segments.length > 0) {
      const segSeries = mainChart.addSeries(LineSeries, {
        color: '#94a3b8',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const pts: { time: UTCTimestamp; value: number }[] = [];
      data.analysis.segments.forEach((seg, idx) => {
        if (idx === 0) {
          pts.push({ time: seg.start_time as UTCTimestamp, value: seg.start_price });
        }
        pts.push({ time: seg.end_time as UTCTimestamp, value: seg.end_price });
      });
      const uniq: { time: UTCTimestamp; value: number }[] = [];
      for (const p of pts) {
        if (!uniq.length || p.time > uniq[uniq.length - 1].time) {
          uniq.push(p);
        }
      }
      segSeries.setData(uniq);
    }

    // 4. Centers (中枢 ZG/ZD 水平边界线)
    if (layers.centers && data.analysis.centers.length > 0) {
      for (const c of data.analysis.centers) {
        if (c.end_time <= c.start_time) continue;
        const zgLine = mainChart.addSeries(LineSeries, {
          color: 'rgba(16, 185, 129, 0.72)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        zgLine.setData([
          { time: c.start_time as UTCTimestamp, value: c.zg },
          { time: c.end_time as UTCTimestamp, value: c.zg },
        ]);

        const zdLine = mainChart.addSeries(LineSeries, {
          color: 'rgba(244, 91, 105, 0.72)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        zdLine.setData([
          { time: c.start_time as UTCTimestamp, value: c.zd },
          { time: c.end_time as UTCTimestamp, value: c.zd },
        ]);
      }
    }

    // Right price-axis label budget: <= 8 total (1 slot reserved for live close price)
    let axisBudget = 7;
    const takeAxisSlot = () => {
      if (axisBudget > 0) {
        axisBudget -= 1;
        return true;
      }
      return false;
    };

    // Reserve highest-priority slots for User Real Position Lines (Entry / SL / TP)
    const userPosLinesToDraw: Array<{ price: number; color: string; title: string; lineWidth: 1 | 2 }> = [];
    if (userPosition && userPosition.entry > 0) {
      userPosLinesToDraw.push({
        price: userPosition.entry,
        color: '#0284C7',
        lineWidth: 2,
        title: lang === 'zh' ? (userPosition.side === 'long' ? '我的多单' : '我的空单') : userPosition.side === 'long' ? 'My Long' : 'My Short',
      });
      if (userPosition.stop && userPosition.stop > 0) {
        userPosLinesToDraw.push({
          price: userPosition.stop,
          color: '#EA580C',
          lineWidth: 2,
          title: lang === 'zh' ? '我的止损' : 'My SL',
        });
      }
      if (userPosition.tp && userPosition.tp > 0) {
        userPosLinesToDraw.push({
          price: userPosition.tp,
          color: '#7C3AED',
          lineWidth: 2,
          title: lang === 'zh' ? '我的止盈' : 'My TP',
        });
      }
    }
    const reservedForUserPos = Math.min(axisBudget, userPosLinesToDraw.length);
    axisBudget -= reservedForUserPos;

    // 4.2 Dual Moving Average (20 亮黄色 / 60 蓝色) — priority right below plan lines
    if (layers.dual_ma && data.analysis.dual_ma && data.analysis.dual_ma.fast_line.length > 0) {
      const maTag = data.analysis.dual_ma.ma_type.toUpperCase();
      const fastTag = `${maTag}${data.analysis.dual_ma.fast_period}`;
      const slowTag = `${maTag}${data.analysis.dual_ma.slow_period}`;
      const fastPts = data.analysis.dual_ma.fast_line.map((p) => ({
        time: p.time as UTCTimestamp,
        value: p.value,
      }));
      const slowPts = data.analysis.dual_ma.slow_line.map((p) => ({
        time: p.time as UTCTimestamp,
        value: p.value,
      }));

      const showMaLabels = axisBudget >= 2;
      if (showMaLabels) axisBudget -= 2;

      const slowCushion = mainChart.addSeries(LineSeries, {
        color: 'rgba(252, 249, 242, 0.92)',
        lineWidth: 4,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      slowCushion.setData(slowPts);

      const slowSeries = mainChart.addSeries(LineSeries, {
        color: '#2563EB',
        lineWidth: 3,
        priceLineVisible: false,
        lastValueVisible: showMaLabels,
        crosshairMarkerVisible: true,
        title: showMaLabels ? slowTag : undefined,
      });
      slowSeries.setData(slowPts);

      const fastHalo = mainChart.addSeries(LineSeries, {
        color: '#A16207',
        lineWidth: 4,
        priceLineVisible: false,
        lastValueVisible: showMaLabels,
        crosshairMarkerVisible: false,
        title: showMaLabels ? fastTag : undefined,
      });
      fastHalo.setData(fastPts);

      const fastSeries = mainChart.addSeries(LineSeries, {
        color: '#FACC15',
        lineWidth: 3,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: true,
      });
      fastSeries.setData(fastPts);
    }

    // 4.25 币哥 6 线双均线 (MA + EMA 20 / 60 / 120)
    if (layers.six_ma && data.candles.length >= 20) {
      const sixDefs: Array<{ period: number; kind: 'sma' | 'ema'; color: string; width: 1 | 2; dashed?: boolean; title: string }> = [
        { period: 20, kind: 'sma', color: '#EAB308', width: 2, title: 'MA20' },
        { period: 20, kind: 'ema', color: '#CA8A04', width: 1, dashed: true, title: 'EMA20' },
        { period: 60, kind: 'sma', color: '#2563EB', width: 2, title: 'MA60' },
        { period: 60, kind: 'ema', color: '#60A5FA', width: 1, dashed: true, title: 'EMA60' },
        { period: 120, kind: 'sma', color: '#9333EA', width: 2, title: 'MA120' },
        { period: 120, kind: 'ema', color: '#F43F5E', width: 1, dashed: true, title: 'EMA120' },
      ];
      for (const def of sixDefs) {
        const pts = def.kind === 'sma' ? computeSma(data.candles, def.period) : computeEma(data.candles, def.period);
        if (!pts.length) continue;
        const s = mainChart.addSeries(LineSeries, {
          color: def.color,
          lineWidth: def.width,
          lineStyle: def.dashed ? LineStyle.Dashed : LineStyle.Solid,
          priceLineVisible: false,
          lastValueVisible: def.kind === 'sma',
          crosshairMarkerVisible: false,
          title: def.kind === 'sma' ? def.title : undefined,
        });
        s.setData(pts.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
      }
    }

    // 4.5 Fibonacci Retracement (0.382 / 0.5 / 0.618): rendered dynamically in drawHud from visible range & timeframe (no static lines, keeps <=8 right axis labels)

    // 5. Markers: Decluttered — keep deduct (20/60扣) & recent crosses; only latest 1 for regime/signals/absorption
    const markers: SeriesMarker<Time>[] = [];
    if (layers.fractals) {
      for (const f of data.analysis.fractals.slice(-12)) {
        markers.push({
          time: f.time as UTCTimestamp,
          position: f.type === 'top' ? 'aboveBar' : 'belowBar',
          color: f.type === 'top' ? '#0E8F5B' : '#D93829',
          shape: f.type === 'top' ? 'arrowDown' : 'arrowUp',
          size: 0.6,
        });
      }
    }
    if (layers.signals && data.analysis.signals?.length) {
      for (const sig of data.analysis.signals.slice(-1)) {
        markers.push({
          time: sig.time as UTCTimestamp,
          position: sig.type === 'top_div' ? 'aboveBar' : 'belowBar',
          color: sig.type === 'top_div' ? '#D93829' : '#0E8F5B',
          shape: 'circle',
          text: sig.label,
          size: 1.1,
        });
      }
    }
    if (layers.dual_ma && data.analysis.dual_ma?.crosses) {
      for (const cr of data.analysis.dual_ma.crosses.slice(-3)) {
        markers.push({
          time: cr.time as UTCTimestamp,
          position: cr.type === 'golden' ? 'belowBar' : 'aboveBar',
          color: cr.type === 'golden' ? '#1D4ED8' : '#B45309',
          shape: cr.type === 'golden' ? 'arrowUp' : 'arrowDown',
          text: cr.label,
          size: 1.1,
        });
      }
    }
    if (layers.regime && data.analysis.regime?.markers?.length) {
      for (const rm of data.analysis.regime.markers.slice(-1)) {
        markers.push({
          time: rm.time as UTCTimestamp,
          position: 'aboveBar',
          color: '#B45309',
          shape: 'square',
          text: rm.label,
          size: 0.9,
        });
      }
    }
    // 5.3 主力吸筹 / 派发与插针扫损信号 (only latest 1)
    if (layers.absorption && data.analysis.absorption?.length) {
      for (const ab of data.analysis.absorption.slice(-1)) {
        const isBull = ab.type === 'bull_absorb';
        markers.push({
          time: ab.time as UTCTimestamp,
          position: isBull ? 'belowBar' : 'aboveBar',
          color: isBull ? '#D93829' : '#0E8F5B',
          shape: isBull ? 'arrowUp' : 'arrowDown',
          text: lang === 'zh' ? ab.label : ab.label_en,
          size: ab.grade === 'A' ? 1.1 : 0.95,
        });
      }
    }
    // 5.5 图上 20 / 60 均线扣抵光标箭头
    if (layers.deduct && data.candles.length > 22) {
      const lastClose = data.candles[data.candles.length - 1].close;
      const fastP = data.analysis.dual_ma?.fast_period || 20;
      const slowP = data.analysis.dual_ma?.slow_period || 60;
      const idxF = data.candles.length - 1 - fastP;
      if (idxF >= 0) {
        const cF = data.candles[idxF];
        const isLow = lastClose >= cF.close;
        markers.push({
          time: cF.time as UTCTimestamp,
          position: 'aboveBar',
          color: '#CA8A04',
          shape: 'arrowDown',
          text: `${fastP}扣(${isLow ? '低' : '高'})`,
          size: 1.0,
        });
      }
      const idxS = data.candles.length - 1 - slowP;
      if (idxS >= 0) {
        const cS = data.candles[idxS];
        const isLowS = lastClose >= cS.close;
        markers.push({
          time: cS.time as UTCTimestamp,
          position: 'belowBar',
          color: '#2563EB',
          shape: 'arrowUp',
          text: `${slowP}扣(${isLowS ? '低' : '高'})`,
          size: 1.0,
        });
      }
    }
    if (markers.length > 0) {
      markers.sort((a, b) => (a.time as number) - (b.time as number));
      createSeriesMarkers(candleSeries, markers);
    }

    // 6. User Real Position Lines (highest priority solid lines)
    for (const ul of userPosLinesToDraw) {
      candleSeries.createPriceLine({
        price: ul.price,
        color: ul.color,
        lineWidth: ul.lineWidth,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: ul.title,
      });
    }

    // 6.2 Trade Plan Price Lines strictly driven by unified decision.plan_side (projection dotted paths REMOVED)
    const activePlan: TradePlan | undefined =
      effSide === 'bull' ? data.analysis.plans?.bull_plan : effSide === 'bear' ? data.analysis.plans?.bear_plan : undefined;

    if (layers.plan && activePlan && effSide) {
      const isBull = effSide === 'bull';
      const pfx = isCounterTrend
        ? lang === 'zh'
          ? '逆势·'
          : 'Ctr '
        : isPreviewPlan
        ? lang === 'zh'
          ? '预案·'
          : 'Prev '
        : '';
      const entryLbl = takeAxisSlot();
      const slLbl = takeAxisSlot();
      const t1Lbl = takeAxisSlot();
      const t2Lbl = takeAxisSlot();

      candleSeries.createPriceLine({
        price: activePlan.stop_loss,
        color: isCounterTrend ? '#DC2626' : isPreviewPlan ? '#94A3B8' : '#D93829',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: slLbl,
        title: slLbl ? `${pfx}${lang === 'zh' ? (isBull ? '多单止损' : '空单止损') : 'SL'}` : '',
      });
      candleSeries.createPriceLine({
        price: (activePlan.entry_low + activePlan.entry_high) / 2,
        color: isCounterTrend ? '#EA580C' : isPreviewPlan ? '#94A3B8' : '#141413',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: entryLbl,
        title: entryLbl ? `${pfx}${lang === 'zh' ? (isBull ? '做多买入' : '开空入场') : isBull ? 'Buy' : 'Short'}` : '',
      });
      candleSeries.createPriceLine({
        price: activePlan.t1,
        color: isCounterTrend ? '#94A3B8' : isPreviewPlan ? '#CBD5E1' : '#1D4ED8',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: t1Lbl,
        title: t1Lbl ? `${pfx}${lang === 'zh' ? '目标T1' : 'T1'}` : '',
      });
      candleSeries.createPriceLine({
        price: activePlan.t2,
        color: isCounterTrend ? '#94A3B8' : isPreviewPlan ? '#CBD5E1' : '#0E8F5B',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: t2Lbl,
        title: t2Lbl ? `${pfx}${lang === 'zh' ? '目标T2' : 'T2'}` : '',
      });
    }

    // 7. Sub-chart: OI (持仓量变化% · 挤空四象限着色) or MACD — always aligned 1:1 with data.candles timestamps
    const candlesList = data.candles;
    if (subChartMode === 'oi' && derivData?.oi?.series?.length) {
      const quadColor: Record<string, string> = {
        short_covering: 'rgba(245, 158, 11, 0.85)',
        new_longs: 'rgba(217, 56, 41, 0.78)',
        new_shorts: 'rgba(14, 143, 91, 0.78)',
        long_liq: 'rgba(13, 148, 136, 0.72)',
        neutral: 'rgba(148, 163, 184, 0.55)',
      };
      const stepSec = INTERVAL_STEP_SEC[interval] || 3600;
      const oiSorted = [...derivData.oi.series].sort((a, b) => a.time - b.time);
      const oiByIdx = new Map<number, { oi_delta_pct: number; quadrant: string }>();
      let cPtr = 0;
      for (const p of oiSorted) {
        while (cPtr + 1 < candlesList.length && candlesList[cPtr + 1].time <= p.time) {
          cPtr++;
        }
        const cTime = candlesList[cPtr].time;
        const nextBound =
          cPtr === candlesList.length - 1 ? cTime + stepSec * 1.5 : candlesList[cPtr + 1].time;
        if (p.time >= cTime && p.time < nextBound) {
          const prev = oiByIdx.get(cPtr);
          if (prev) {
            oiByIdx.set(cPtr, {
              oi_delta_pct: Number((prev.oi_delta_pct + p.oi_delta_pct).toFixed(4)),
              quadrant: p.quadrant,
            });
          } else {
            oiByIdx.set(cPtr, { oi_delta_pct: p.oi_delta_pct, quadrant: p.quadrant });
          }
        }
      }
      const oiHistData: Array<
        | { time: UTCTimestamp; value: number; color: string }
        | { time: UTCTimestamp }
      > = candlesList.map((c, idx) => {
        const rec = oiByIdx.get(idx);
        if (!rec) return { time: c.time as UTCTimestamp };
        return {
          time: c.time as UTCTimestamp,
          value: rec.oi_delta_pct,
          color: quadColor[rec.quadrant] || quadColor.neutral,
        };
      });
      const zeroLineData: Array<
        | { time: UTCTimestamp; value: number }
        | { time: UTCTimestamp }
      > = candlesList.map((c, idx) =>
        oiByIdx.has(idx) ? { time: c.time as UTCTimestamp, value: 0 } : { time: c.time as UTCTimestamp }
      );
      const oiHist = macdChart.addSeries(HistogramSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
        priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
      });
      oiHist.setData(oiHistData);
      const zeroLine = macdChart.addSeries(LineSeries, {
        color: 'rgba(148, 163, 184, 0.45)',
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      zeroLine.setData(zeroLineData);
    } else if (data.macd.length > 0) {
      const macdByTime = new Map<number, (typeof data.macd)[number]>();
      for (const m of data.macd) {
        macdByTime.set(m.time, m);
      }
      const histSeries = macdChart.addSeries(HistogramSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
      });
      histSeries.setData(
        candlesList.map((c) => {
          const m = macdByTime.get(c.time);
          if (!m) return { time: c.time as UTCTimestamp };
          return {
            time: c.time as UTCTimestamp,
            value: m.hist,
            color: m.hist >= 0 ? 'rgba(217, 56, 41, 0.68)' : 'rgba(14, 143, 91, 0.68)',
          };
        })
      );

      const difSeries = macdChart.addSeries(LineSeries, {
        color: '#141413',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      difSeries.setData(
        candlesList.map((c) => {
          const m = macdByTime.get(c.time);
          return m ? { time: c.time as UTCTimestamp, value: m.dif } : { time: c.time as UTCTimestamp };
        })
      );

      const deaSeries = macdChart.addSeries(LineSeries, {
        color: '#F05C00',
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      deaSeries.setData(
        candlesList.map((c) => {
          const m = macdByTime.get(c.time);
          return m ? { time: c.time as UTCTimestamp, value: m.dea } : { time: c.time as UTCTimestamp };
        })
      );
    } else {
      const spacerSeries = macdChart.addSeries(LineSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      spacerSeries.setData(candlesList.map((c) => ({ time: c.time as UTCTimestamp })));
    }

    if (
      isSameChart &&
      savedRange &&
      savedRange.to > 2 &&
      savedRange.from < data.candles.length - 1
    ) {
      mainChart.timeScale().setVisibleLogicalRange(savedRange);
    } else {
      mainChart.priceScale('right').applyOptions({ autoScale: true });
      const defBars = getDefaultVisibleBars(interval);
      if (data.candles.length > defBars) {
        mainChart.timeScale().setVisibleLogicalRange({
          from: data.candles.length - defBars,
          to: data.candles.length + 10,
        });
      } else {
        mainChart.timeScale().fitContent();
      }
    }
    const syncedRange = mainChart.timeScale().getVisibleLogicalRange();
    if (syncedRange) {
      try {
        macdChart.timeScale().setVisibleLogicalRange(syncedRange);
      } catch {
        // ignore transient range errors
      }
    }
    activePaneRef.current = 'main';
    } finally {
      isRebuildingRef.current = false;
    }
  }, [data, interval, layers, activePlanSide, lang, compareCandles, compareSymbol, userPosition, derivData, subChartMode]);

  // Shift key state for quick Shift + Click Measure Ruler
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      shiftDownRef.current = e.shiftKey;
      setShiftHeld(e.shiftKey);
    };
    const onBlur = () => {
      shiftDownRef.current = false;
      setShiftHeld(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // HUD Canvas: VPVR Volume Profile (with Chinese annotations) + R:R Box + Shift Measure Box
  const drawHud = useCallback(() => {
    const canvas = hudCanvasRef.current;
    const container = mainContainerRef.current;
    const mainChart = mainChartRef.current;
    const series = candleSeriesRef.current;
    if (!canvas || !container || !mainChart || !series) return;

    const cssW = container.clientWidth;
    const cssH = container.clientHeight;
    if (cssW <= 20 || cssH <= 20) return;

    const hasHudWork =
      layers.dual_ma ||
      layers.bull_band ||
      layers.fvg ||
      layers.vpvr ||
      layers.fib ||
      layers.projection ||
      layers.channel ||
      Boolean(manualChannel) ||
      channelDrawMode ||
      Boolean(rrTool?.enabled && rrTool.entry > 0) ||
      Boolean(measurePts && measurePts.length > 0);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    dynamicSnapRef.current = [];

    if (!hasHudWork) return;

    const candles = data?.candles || [];
    if (!candles.length) return;

    type PillCall = {
      text: string;
      x: number;
      y: number;
      fg: string;
      bg: string;
      border: string;
      alignRight?: boolean;
    };
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const pendingFvgLabels: PillCall[] = [];
    const pendingVpvrLabels: PillCall[] = [];
    const pendingFibLabels: PillCall[] = [];
    const pendingChannelLabels: PillCall[] = [];

    const drawPill = (text: string, x: number, y: number, fg: string, bg: string, border: string, alignRight = false) => {
      ctx.font = '600 10.5px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      const padX = 7;
      const metrics = ctx.measureText(text);
      const boxW = metrics.width + padX * 2;
      const boxH = 18;
      const drawX = Math.max(4, Math.min(cssW - boxW - 4, alignRight ? x - boxW : x));
      const baseY = Math.max(4, Math.min(cssH - boxH - 4, y - boxH / 2));

      const overlaps = (candY: number) => {
        const cx1 = drawX - 2;
        const cy1 = candY - 2;
        const cx2 = drawX + boxW + 2;
        const cy2 = candY + boxH + 2;
        for (const b of placedBoxes) {
          if (cx1 < b.x2 && cx2 > b.x1 && cy1 < b.y2 && cy2 > b.y1) return true;
        }
        return false;
      };

      const offsets = [0, -21, 21, -42, 42, -63, 63, -84, 84];
      let drawY = baseY;
      for (const off of offsets) {
        const candY = Math.max(4, Math.min(cssH - boxH - 4, baseY + off));
        if (!overlaps(candY)) {
          drawY = candY;
          break;
        }
      }
      placedBoxes.push({ x1: drawX - 2, y1: drawY - 2, x2: drawX + boxW + 2, y2: drawY + boxH + 2 });

      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(drawX, drawY, boxW, boxH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, drawX + padX, drawY + boxH / 2 + 0.5);
      return { x: drawX, y: drawY, w: boxW, h: boxH };
    };

    // 0.4 牛熊20带 (EMA20 + MA20/SMA20 云带填充)
    if (
      layers.bull_band &&
      data?.analysis.bull_band?.ema_line?.length &&
      data.analysis.bull_band.sma_line?.length
    ) {
      const emaPts = data.analysis.bull_band.ema_line;
      const smaPts = data.analysis.bull_band.sma_line;
      const tsScale = mainChart.timeScale();
      const len = Math.min(emaPts.length, smaPts.length);
      for (let k = 1; k < len; k++) {
        const x0 = tsScale.timeToCoordinate(emaPts[k - 1].time as UTCTimestamp);
        const x1 = tsScale.timeToCoordinate(emaPts[k].time as UTCTimestamp);
        if (x0 === null || x1 === null) continue;
        const nx0 = Number(x0);
        const nx1 = Number(x1);
        if (nx1 < 0 || nx0 > cssW) continue;
        const yE0 = series.priceToCoordinate(emaPts[k - 1].value);
        const yE1 = series.priceToCoordinate(emaPts[k].value);
        const yS0 = series.priceToCoordinate(smaPts[k - 1].value);
        const yS1 = series.priceToCoordinate(smaPts[k].value);
        if (yE0 === null || yE1 === null || yS0 === null || yS1 === null) continue;

        const isBullCloud = emaPts[k].value >= smaPts[k].value;
        ctx.fillStyle = isBullCloud ? 'rgba(217, 56, 41, 0.11)' : 'rgba(14, 143, 91, 0.11)';
        ctx.beginPath();
        ctx.moveTo(nx0, Number(yE0));
        ctx.lineTo(nx1, Number(yE1));
        ctx.lineTo(nx1, Number(yS1));
        ctx.lineTo(nx0, Number(yS0));
        ctx.closePath();
        ctx.fill();
      }
    }

    // 0.5 机构失衡缺口 (FVG Zones · 自动跟踪未回补区间)
    if (layers.fvg && data?.analysis.fvg_zones?.length) {
      const fvgRightEdge = layers.vpvr
        ? Math.max(80, cssW - Math.min(138, Math.round(cssW * 0.16)) - 8)
        : Math.max(80, cssW - 58);

      for (const z of data.analysis.fvg_zones) {
        const yTop = series.priceToCoordinate(z.top);
        const yBot = series.priceToCoordinate(z.bottom);
        if (yTop === null || yBot === null) continue;
        const yT = Number(yTop);
        const yB = Number(yBot);
        if ((yT < 0 && yB < 0) || (yT > cssH && yB > cssH)) continue;

        const rawX = mainChart.timeScale().timeToCoordinate(z.start_time as UTCTimestamp);
        const x0 = rawX !== null ? Math.max(8, Math.min(fvgRightEdge - 40, Number(rawX))) : 8;
        const boxY = Math.min(yT, yB);
        const boxH = Math.max(3, Math.abs(yB - yT));
        const boxW = Math.max(36, fvgRightEdge - x0);
        const isBull = z.type === 'bull';

        ctx.fillStyle = isBull ? 'rgba(217, 56, 41, 0.09)' : 'rgba(14, 143, 91, 0.09)';
        ctx.fillRect(x0, boxY, boxW, boxH);

        ctx.save();
        ctx.strokeStyle = isBull ? 'rgba(217, 56, 41, 0.45)' : 'rgba(14, 143, 91, 0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, boxY);
        ctx.lineTo(x0 + boxW, boxY);
        ctx.moveTo(x0, boxY + boxH);
        ctx.lineTo(x0 + boxW, boxY + boxH);
        ctx.stroke();

        const yMid = series.priceToCoordinate(z.ce_mid);
        if (yMid !== null && z.ce_mid >= z.bottom && z.ce_mid <= z.top && boxH >= 12) {
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = isBull ? 'rgba(217, 56, 41, 0.35)' : 'rgba(14, 143, 91, 0.35)';
          ctx.beginPath();
          ctx.moveTo(x0, Number(yMid));
          ctx.lineTo(x0 + boxW, Number(yMid));
          ctx.stroke();
        }
        ctx.restore();

        if (!compact) {
          const isNarrow = cssW < 480;
          const fillTxt = z.fill_pct >= 5 ? ` · 补${Math.round(z.fill_pct)}%` : '';
          const lbl = isNarrow
            ? `${isBull ? '多FVG' : '空FVG'} $${fmtPrice(isBull ? z.bottom : z.top)}`
            : lang === 'zh'
              ? `${isBull ? '多头FVG' : '空头FVG'} $${fmtPrice(z.bottom)}~$${fmtPrice(z.top)}${fillTxt}`
              : `${isBull ? 'Bull FVG' : 'Bear FVG'} $${fmtPrice(z.bottom)}-$${fmtPrice(z.top)}`;
          const pillX = isNarrow
            ? Math.max(8, Math.min(x0 + 4, Math.max(8, fvgRightEdge - 140)))
            : Math.max(12, Math.min(x0 + 6, Math.max(12, fvgRightEdge - 340)));
          pendingFvgLabels.push({
            text: lbl,
            x: pillX,
            y: boxY + boxH / 2,
            fg: isBull ? '#B91C1C' : '#0E8F5B',
            bg: 'rgba(252, 249, 242, 0.94)',
            border: isBull ? 'rgba(217, 56, 41, 0.48)' : 'rgba(14, 143, 91, 0.48)',
            alignRight: false,
          });
        }
      }
    }

    // 1. VPVR 筹码分布密集峰 (Visible Range Volume Profile + Direct Annotations)
    if (layers.vpvr && candles.length >= 6) {
      const range = mainChart.timeScale().getVisibleLogicalRange();
      const fromIdx = Math.max(0, Math.floor(range?.from ?? Math.max(0, candles.length - 120)));
      const toIdx = Math.min(candles.length - 1, Math.ceil(range?.to ?? candles.length - 1));
      const vis = toIdx - fromIdx >= 4 ? candles.slice(fromIdx, toIdx + 1) : candles.slice(-120);

      let minP = Infinity;
      let maxP = -Infinity;
      for (const c of vis) {
        if (c.low < minP) minP = c.low;
        if (c.high > maxP) maxP = c.high;
      }

      if (Number.isFinite(minP) && Number.isFinite(maxP) && maxP > minP) {
        const BINS = 24;
        const step = (maxP - minP) / BINS;
        const bins = Array.from({ length: BINS }, (_, i) => ({
          idx: i,
          low: minP + i * step,
          high: minP + (i + 1) * step,
          upVol: 0,
          downVol: 0,
          total: 0,
        }));

        for (const c of vis) {
          const vol = Math.max(1, c.volume || 1);
          const loB = Math.max(0, Math.min(BINS - 1, Math.floor((c.low - minP) / step)));
          const hiB = Math.max(0, Math.min(BINS - 1, Math.floor((c.high - minP) / step)));
          const span = hiB - loB + 1;
          const partVol = vol / span;
          const isUp = c.close >= c.open;
          for (let b = loB; b <= hiB; b++) {
            if (isUp) bins[b].upVol += partVol;
            else bins[b].downVol += partVol;
            bins[b].total += partVol;
          }
        }

        let maxBinVol = 0;
        let totalVol = 0;
        let pocIdx = 0;
        for (let i = 0; i < BINS; i++) {
          totalVol += bins[i].total;
          if (bins[i].total > maxBinVol) {
            maxBinVol = bins[i].total;
            pocIdx = i;
          }
        }

        // 70% Value Area expansion around POC
        let vaLo = pocIdx;
        let vaHi = pocIdx;
        let vaVol = bins[pocIdx].total;
        while (vaVol < totalVol * 0.7 && (vaLo > 0 || vaHi < BINS - 1)) {
          const leftV = vaLo > 0 ? bins[vaLo - 1].total : -1;
          const rightV = vaHi < BINS - 1 ? bins[vaHi + 1].total : -1;
          if (rightV >= leftV && rightV >= 0) {
            vaHi++;
            vaVol += rightV;
          } else if (leftV >= 0) {
            vaLo--;
            vaVol += leftV;
          } else {
            break;
          }
        }

        const rightEdge = cssW - 68;
        const maxBarW = compact ? Math.min(72, cssW * 0.16) : Math.min(130, cssW * 0.21);

        if (maxBinVol > 0 && rightEdge > 120) {
          for (let i = 0; i < BINS; i++) {
            const b = bins[i];
            if (b.total <= 0) continue;
            const yTop = series.priceToCoordinate(b.high);
            const yBot = series.priceToCoordinate(b.low);
            if (yTop === null || yBot === null) continue;
            const barY = Math.min(yTop, yBot) + 1;
            const barH = Math.max(2, Math.abs(yBot - yTop) - 2);
            const totalW = Math.max(2, (b.total / maxBinVol) * maxBarW);
            const upW = totalW * (b.upVol / b.total);
            const downW = totalW - upW;
            const inVa = i >= vaLo && i <= vaHi;
            const isPoc = i === pocIdx;
            const alpha = isPoc ? 0.52 : inVa ? 0.28 : 0.11;

            ctx.fillStyle = `rgba(14, 143, 91, ${alpha})`;
            ctx.fillRect(rightEdge - downW, barY, downW, barH);
            ctx.fillStyle = `rgba(217, 56, 41, ${alpha})`;
            ctx.fillRect(rightEdge - totalW, barY, upW, barH);

            if (isPoc) {
              ctx.strokeStyle = '#F05C00';
              ctx.lineWidth = 1.5;
              ctx.strokeRect(rightEdge - totalW, barY, totalW, barH);
            }
          }

          // Guide Lines + Plain-Chinese Direct Chart Annotations
          const pocPrice = (bins[pocIdx].low + bins[pocIdx].high) / 2;
          const vahPrice = bins[vaHi].high;
          const valPrice = bins[vaLo].low;
          dynamicSnapRef.current.push(pocPrice, vahPrice, valPrice);
          const yPoc = series.priceToCoordinate(pocPrice);
          const yVah = series.priceToCoordinate(vahPrice);
          const yVal = series.priceToCoordinate(valPrice);
          const lastClose = candles[candles.length - 1].close;
          const ema20Val = data?.analysis.dual_ma?.fast_val || 0;
          const isEmaResonant = ema20Val > 0 && Math.abs(ema20Val - pocPrice) / pocPrice <= 0.015;
          const showFullLabels = !compact && cssW >= 480;

          if (yVah !== null && yVah > 8 && yVah < cssH - 8) {
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = 'rgba(29, 78, 216, 0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(10, yVah);
            ctx.lineTo(rightEdge, yVah);
            ctx.stroke();
            ctx.restore();
            if (showFullLabels) {
              pendingVpvrLabels.push({
                text: `▲ VAH 70%筹码上沿 $${fmtPrice(vahPrice)} (放量站上加速)`,
                x: 12,
                y: yVah,
                fg: '#1D4ED8',
                bg: 'rgba(252, 249, 242, 0.94)',
                border: 'rgba(29, 78, 216, 0.42)',
              });
            }
          }

          if (yVal !== null && yVal > 8 && yVal < cssH - 8) {
            ctx.save();
            ctx.setLineDash([3, 4]);
            ctx.strokeStyle = 'rgba(14, 143, 91, 0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(10, yVal);
            ctx.lineTo(rightEdge, yVal);
            ctx.stroke();
            ctx.restore();
            if (showFullLabels && (yVah === null || Math.abs(yVal - yVah) > 22)) {
              pendingVpvrLabels.push({
                text: `▼ VAL 70%筹码下沿 $${fmtPrice(valPrice)} (跌破防跳水)`,
                x: 12,
                y: yVal,
                fg: '#0E8F5B',
                bg: 'rgba(252, 249, 242, 0.94)',
                border: 'rgba(14, 143, 91, 0.42)',
              });
            }
          }

          if (yPoc !== null && yPoc > 8 && yPoc < cssH - 8) {
            ctx.save();
            ctx.setLineDash([6, 4]);
            ctx.strokeStyle = '#F05C00';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(10, yPoc);
            ctx.lineTo(rightEdge, yPoc);
            ctx.stroke();
            ctx.restore();

            let labelY: number = yPoc;
            if (yVah !== null && Math.abs(labelY - yVah) < 20) labelY = Number(yPoc) + 18;
            const roleTxt = lastClose >= pocPrice ? '现价在上=强支撑' : '现价在下=套牢压力墙';
            const resTxt = isEmaResonant ? ' · 与均线共振' : '';
            pendingVpvrLabels.push({
              text: showFullLabels
                ? `POC 庄家成本峰 $${fmtPrice(pocPrice)} · ${roleTxt}${resTxt}`
                : `POC $${fmtPrice(pocPrice)}`,
              x: 12,
              y: labelY,
              fg: '#D95000',
              bg: 'rgba(245, 233, 217, 0.96)',
              border: 'rgba(240, 92, 0, 0.55)',
            });
          }
        }
      }
    }

    // 1.5 Dynamic Visible-Range Fibonacci Retracement (adapts to timeframe 1H/4H/1D/1W & zoom/scroll window)
    if (layers.fib && candles.length >= 10) {
      const range = mainChart.timeScale().getVisibleLogicalRange();
      const fromIdx = Math.max(0, Math.floor(range?.from ?? Math.max(0, candles.length - 120)));
      const toIdx = Math.min(candles.length - 1, Math.ceil(range?.to ?? candles.length - 1));
      const visStart = toIdx - fromIdx >= 9 ? fromIdx : Math.max(0, candles.length - 120);
      const visEnd = toIdx - fromIdx >= 9 ? toIdx : candles.length - 1;
      const vis = candles.slice(visStart, visEnd + 1);

      if (vis.length >= 10) {
        let hiIdx = 0;
        let loIdx = 0;
        for (let i = 1; i < vis.length; i++) {
          if (vis[i].high > vis[hiIdx].high) hiIdx = i;
          if (vis[i].low < vis[loIdx].low) loIdx = i;
        }
        const swingHigh = vis[hiIdx].high;
        const swingLow = vis[loIdx].low;
        const hiTime = vis[hiIdx].time;
        const loTime = vis[loIdx].time;

        if (swingHigh > swingLow) {
          const isUp = loIdx <= hiIdx;
          const useLog = (interval === '1d' || interval === '1w') && swingLow > 0;
          const fibRightEdge = layers.vpvr
            ? Math.max(120, cssW - Math.min(138, Math.round(cssW * 0.16)) - 8)
            : Math.max(120, cssW - 68);
          const tsScale = mainChart.timeScale();
          const anchorLeftTime = Math.min(hiTime, loTime);
          const rawStartX = tsScale.timeToCoordinate(anchorLeftTime as UTCTimestamp);
          const startX = rawStartX !== null ? Math.max(10, Math.min(fibRightEdge - 80, Number(rawStartX))) : 10;
          const showFullFib = !compact && cssW >= 460;

          const drawAnchor = (t: number, price: number, text: string, color: string) => {
            const x = tsScale.timeToCoordinate(t as UTCTimestamp);
            const y = series.priceToCoordinate(price);
            if (x === null || y === null) return;
            const nx = Number(x);
            const ny = Number(y);
            if (nx < 0 || nx > cssW - 10 || ny < 0 || ny > cssH) return;
            ctx.save();
            ctx.fillStyle = color;
            ctx.strokeStyle = '#FCF9F2';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(nx, ny, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            pendingFibLabels.push({
              text,
              x: Math.min(fibRightEdge - 4, nx + 6),
              y: ny,
              fg: color,
              bg: 'rgba(252, 249, 242, 0.92)',
              border: 'rgba(126, 34, 206, 0.35)',
              alignRight: nx > fibRightEdge - 90,
            });
          };

          drawAnchor(hiTime, swingHigh, `Fib顶 $${fmtPrice(swingHigh)}`, '#7E22CE');
          drawAnchor(loTime, swingLow, `Fib底 $${fmtPrice(swingLow)}`, '#6D28D9');
          dynamicSnapRef.current.push(swingHigh, swingLow);

          const ratios: Array<0.382 | 0.5 | 0.618> = [0.382, 0.5, 0.618];
          const logHi = useLog ? Math.log(swingHigh) : 0;
          const logLo = useLog ? Math.log(swingLow) : 0;
          for (const r of ratios) {
            const price = useLog
              ? Math.exp(isUp ? logHi - r * (logHi - logLo) : logLo + r * (logHi - logLo))
              : isUp
                ? swingHigh - r * (swingHigh - swingLow)
                : swingLow + r * (swingHigh - swingLow);
            dynamicSnapRef.current.push(price);
            const y = series.priceToCoordinate(price);
            if (y === null) continue;
            const ny = Number(y);
            if (ny <= 6 || ny >= cssH - 6) continue;
            const isGolden = r === 0.618;
            ctx.save();
            ctx.setLineDash(isGolden ? [6, 4] : [3, 4]);
            ctx.strokeStyle = isGolden ? '#7E22CE' : 'rgba(126, 34, 206, 0.45)';
            ctx.lineWidth = isGolden ? 1.4 : 1;
            ctx.beginPath();
            ctx.moveTo(startX, ny);
            ctx.lineTo(fibRightEdge, ny);
            ctx.stroke();
            ctx.restore();

            const suffix = isGolden && showFullFib ? (useLog ? ' · 对数黄金位' : ' · 黄金位') : '';
            pendingFibLabels.push({
              text: `Fib ${r} $${fmtPrice(price)}${suffix}`,
              x: fibRightEdge - 4,
              y: ny,
              fg: isGolden ? '#FFFFFF' : '#6B21A8',
              bg: isGolden ? '#7E22CE' : 'rgba(250, 245, 255, 0.94)',
              border: isGolden ? '#581C87' : 'rgba(126, 34, 206, 0.42)',
              alignRight: true,
            });
          }
        }
      }
    }

    // 1.8 Conditional Trend Projection Dashed Paths (drawn on HUD canvas to preserve 1:1 sub-chart logical alignment)
    if (layers.projection && candles.length >= 2) {
      const projPlan =
        activePlanSide === 'bull'
          ? data?.analysis.plans?.bull_plan
          : data?.analysis.plans?.bear_plan;
      const paths = projPlan?.projection_paths;
      if (paths && (paths.primary?.length >= 2 || paths.secondary?.length >= 2)) {
        const lastCandleTime = candles[candles.length - 1].time;
        const barStep = Math.max(
          60,
          candles[candles.length - 1].time - candles[candles.length - 2].time
        ) || INTERVAL_STEP_SEC[interval] || 3600;
        const axisW = Math.max(52, mainChart.priceScale('right').width());
        const clipW = Math.max(40, cssW - axisW);
        const tsScale = mainChart.timeScale();
        const isBullProj = activePlanSide === 'bull';

        const mapPts = (arr: Array<{ time: number; value: number }> | undefined) => {
          if (!arr?.length) return [];
          const mapped: Array<{ x: number; y: number }> = [];
          for (const pt of arr) {
            if (!Number.isFinite(pt.value) || pt.value <= 0) continue;
            const offsetBars = (pt.time - lastCandleTime) / barStep;
            const x = tsScale.logicalToCoordinate((candles.length - 1 + offsetBars) as Logical);
            const y = series.priceToCoordinate(pt.value);
            if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) continue;
            mapped.push({ x: Number(x), y: Number(y) });
          }
          return mapped;
        };

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, clipW, cssH);
        ctx.clip();

        const secondaryPts = mapPts(paths.secondary);
        if (secondaryPts.length >= 2) {
          ctx.save();
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = isBullProj ? 'rgba(14, 143, 91, 0.72)' : 'rgba(217, 56, 41, 0.72)';
          ctx.lineWidth = 1.4;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(secondaryPts[0].x, secondaryPts[0].y);
          for (let i = 1; i < secondaryPts.length; i++) {
            ctx.lineTo(secondaryPts[i].x, secondaryPts[i].y);
          }
          ctx.stroke();
          ctx.restore();
        }

        const primaryPts = mapPts(paths.primary);
        if (primaryPts.length >= 2) {
          ctx.save();
          ctx.setLineDash([6, 4]);
          ctx.strokeStyle = isBullProj ? '#D93829' : '#0E8F5B';
          ctx.lineWidth = 2.0;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(primaryPts[0].x, primaryPts[0].y);
          for (let i = 1; i < primaryPts.length; i++) {
            ctx.lineTo(primaryPts[i].x, primaryPts[i].y);
          }
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = isBullProj ? '#D93829' : '#0E8F5B';
          ctx.strokeStyle = '#FCF9F2';
          ctx.lineWidth = 1.2;
          for (let i = 1; i < primaryPts.length; i++) {
            ctx.beginPath();
            ctx.arc(primaryPts[i].x, primaryPts[i].y, 2.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }

        ctx.restore();
      }
    }

    // 1.9 Dual-Mode Parallel Trend Channels (Auto Regression + Manual 3-Point Draw)
    if (candles.length >= 2 && (layers.channel || manualChannel || channelDrawMode)) {
      const lastIdx = candles.length - 1;
      const lastClose = candles[lastIdx].close;
      const barStep =
        candles.length >= 2
          ? Math.max(60, candles[lastIdx].time - candles[lastIdx - 1].time)
          : INTERVAL_STEP_SEC[interval] || 3600;
      const tsScale = mainChart.timeScale();
      const axisW = Math.max(52, mainChart.priceScale('right').width());
      const plotW = Math.max(40, cssW - axisW);

      const timeToLogical = (t: number): number => {
        if (t <= candles[0].time) {
          return (t - candles[0].time) / barStep;
        }
        if (t >= candles[lastIdx].time) {
          return lastIdx + (t - candles[lastIdx].time) / barStep;
        }
        let lo = 0;
        let hi = lastIdx;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1;
          if (candles[mid].time <= t) lo = mid;
          else hi = mid;
        }
        const span = Math.max(1, candles[hi].time - candles[lo].time);
        return lo + (t - candles[lo].time) / span;
      };

      const drawParallelChannel = (
        startL: number,
        endL: number,
        upperAt: (l: number) => number,
        lowerAt: (l: number) => number,
        fillStyle: string,
        railColor: string,
        labelPrefix: string,
        isPreview = false
      ) => {
        const x1 = tsScale.logicalToCoordinate(startL as Logical);
        const x2 = tsScale.logicalToCoordinate(endL as Logical);
        const yU1 = series.priceToCoordinate(upperAt(startL));
        const yU2 = series.priceToCoordinate(upperAt(endL));
        const yL1 = series.priceToCoordinate(lowerAt(startL));
        const yL2 = series.priceToCoordinate(lowerAt(endL));
        if (
          x1 === null ||
          x2 === null ||
          yU1 === null ||
          yU2 === null ||
          yL1 === null ||
          yL2 === null
        ) {
          return;
        }
        const nx1 = Number(x1);
        const nx2 = Number(x2);
        const nyU1 = Number(yU1);
        const nyU2 = Number(yU2);
        const nyL1 = Number(yL1);
        const nyL2 = Number(yL2);
        const nyM1 = (nyU1 + nyL1) / 2;
        const nyM2 = (nyU2 + nyL2) / 2;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, plotW, cssH);
        ctx.clip();

        // Translucent warm yellow fill
        ctx.fillStyle = fillStyle;
        ctx.beginPath();
        ctx.moveTo(nx1, nyU1);
        ctx.lineTo(nx2, nyU2);
        ctx.lineTo(nx2, nyL2);
        ctx.lineTo(nx1, nyL1);
        ctx.closePath();
        ctx.fill();

        // Upper & Lower solid rails
        ctx.strokeStyle = railColor;
        ctx.lineWidth = isPreview ? 1.3 : 1.7;
        ctx.setLineDash(isPreview ? [5, 3] : []);
        ctx.beginPath();
        ctx.moveTo(nx1, nyU1);
        ctx.lineTo(nx2, nyU2);
        ctx.moveTo(nx1, nyL1);
        ctx.lineTo(nx2, nyL2);
        ctx.stroke();

        // Dashed midline
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = isPreview ? 'rgba(37, 99, 235, 0.55)' : 'rgba(29, 78, 216, 0.72)';
        ctx.beginPath();
        ctx.moveTo(nx1, nyM1);
        ctx.lineTo(nx2, nyM2);
        ctx.stroke();

        ctx.restore();

        if (isPreview) return;

        const uNow = upperAt(lastIdx);
        const lNow = lowerAt(lastIdx);
        const mNow = (uNow + lNow) / 2;
        const hiNow = Math.max(uNow, lNow);
        const loNow = Math.min(uNow, lNow);
        if (hiNow > 0) dynamicSnapRef.current.push(hiNow);
        if (loNow > 0) dynamicSnapRef.current.push(loNow);
        if (mNow > 0) dynamicSnapRef.current.push(mNow);

        const yHiNow = series.priceToCoordinate(hiNow);
        const yLoNow = series.priceToCoordinate(loNow);
        const lblX = Math.max(120, plotW - 6);
        if (!compact && cssW >= 460) {
          if (yHiNow !== null && yHiNow > 10 && yHiNow < cssH - 10) {
            pendingChannelLabels.push({
              text: `${labelPrefix}上轨 $${fmtPrice(hiNow)}`,
              x: lblX,
              y: Number(yHiNow),
              fg: '#1D4ED8',
              bg: 'rgba(254, 249, 195, 0.92)',
              border: 'rgba(37, 99, 235, 0.45)',
              alignRight: true,
            });
          }
          if (yLoNow !== null && yLoNow > 10 && yLoNow < cssH - 10) {
            pendingChannelLabels.push({
              text: `${labelPrefix}下轨 $${fmtPrice(loNow)}`,
              x: lblX,
              y: Number(yLoNow),
              fg: '#1D4ED8',
              bg: 'rgba(254, 249, 195, 0.92)',
              border: 'rgba(37, 99, 235, 0.45)',
              alignRight: true,
            });
          }
        }

        // Breach marker on latest candle if price closes outside rails
        if (lastClose < loNow || lastClose > hiNow) {
          const lastX = tsScale.logicalToCoordinate(lastIdx as Logical);
          const lastY = series.priceToCoordinate(lastClose);
          if (lastX !== null && lastY !== null && Number(lastX) <= plotW - 4) {
            const isDown = lastClose < loNow;
            ctx.save();
            ctx.strokeStyle = isDown ? '#0E8F5B' : '#D93829';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(Number(lastX), Number(lastY), 7, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
            pendingChannelLabels.push({
              text: isDown ? `${labelPrefix}跌破下轨` : `${labelPrefix}突破上轨`,
              x: Math.min(plotW - 6, Number(lastX) + 10),
              y: Number(lastY) + (isDown ? 14 : -14),
              fg: '#FFFFFF',
              bg: isDown ? '#0E8F5B' : '#D93829',
              border: isDown ? '#065F46' : '#991B1B',
            });
          }
        }
      };

      // A. Auto Regression Parallel Channel (visible range, max 120 bars)
      if (layers.channel && candles.length >= 20) {
        const range = tsScale.getVisibleLogicalRange();
        const rawFrom = Math.max(0, Math.floor(range?.from ?? Math.max(0, lastIdx - 90)));
        const rawTo = Math.min(lastIdx, Math.ceil(range?.to ?? lastIdx));
        let visStart = rawTo - rawFrom >= 19 ? rawFrom : Math.max(0, lastIdx - 90);
        const visEnd = rawTo - rawFrom >= 19 ? rawTo : lastIdx;
        if (visEnd - visStart + 1 > 120) {
          visStart = visEnd - 119;
        }
        const n = visEnd - visStart + 1;
        if (n >= 20) {
          let sumX = 0;
          let sumY = 0;
          let sumXX = 0;
          let sumXY = 0;
          for (let i = 0; i < n; i++) {
            const c = candles[visStart + i];
            const y = (c.high + c.low) / 2;
            sumX += i;
            sumY += y;
            sumXX += i * i;
            sumXY += i * y;
          }
          const denom = n * sumXX - sumX * sumX;
          if (Math.abs(denom) > 1e-9) {
            const m = (n * sumXY - sumX * sumY) / denom;
            const bMid = (sumY - m * sumX) / n;
            const resHi: number[] = [];
            const resLo: number[] = [];
            for (let i = 0; i < n; i++) {
              const c = candles[visStart + i];
              const base = m * i + bMid;
              resHi.push(c.high - base);
              resLo.push(c.low - base);
            }
            resHi.sort((a, b) => a - b);
            resLo.sort((a, b) => a - b);
            const hiIdx = n < 25 ? Math.max(0, n - 2) : Math.min(n - 1, Math.floor(n * 0.96));
            const loIdx = n < 25 ? Math.min(n - 1, 1) : Math.max(0, Math.floor(n * 0.04));
            const upperOff = resHi[hiIdx];
            const lowerOff = resLo[loIdx];
            if (upperOff > lowerOff) {
              drawParallelChannel(
                visStart,
                Math.max(visEnd, lastIdx) + 12,
                (l) => m * (l - visStart) + bMid + upperOff,
                (l) => m * (l - visStart) + bMid + lowerOff,
                'rgba(250, 204, 21, 0.13)',
                'rgba(37, 99, 235, 0.85)',
                '通道'
              );
            }
          }
        }
      }

      // B. Manual 3-Point Saved Parallel Channel
      if (manualChannel && !channelDrawMode) {
        const x1 = timeToLogical(manualChannel.p1.time);
        const x2 = timeToLogical(manualChannel.p2.time);
        const x3 = timeToLogical(manualChannel.p3.time);
        if (Math.abs(x2 - x1) >= 0.01) {
          const slope = (manualChannel.p2.price - manualChannel.p1.price) / (x2 - x1);
          const base = (l: number) => manualChannel.p1.price + slope * (l - x1);
          const offset = manualChannel.p3.price - base(x3);
          const startL = Math.min(x1, x2, x3);
          const endL = Math.max(x1, x2, x3, lastIdx) + 12;
          drawParallelChannel(
            startL,
            endL,
            (l) => base(l) + Math.max(0, offset),
            (l) => base(l) + Math.min(0, offset),
            'rgba(250, 204, 21, 0.17)',
            '#1D4ED8',
            '手画'
          );
        }
        // Anchor dots for P1/P2/P3
        for (const pt of [manualChannel.p1, manualChannel.p2, manualChannel.p3]) {
          const px = tsScale.logicalToCoordinate(timeToLogical(pt.time) as Logical);
          const py = series.priceToCoordinate(pt.price);
          if (px !== null && py !== null && Number(px) <= plotW) {
            ctx.save();
            ctx.fillStyle = '#1D4ED8';
            ctx.strokeStyle = '#FCF9F2';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(Number(px), Number(py), 3.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // C. In-progress 3-point interactive drawing preview
      if (channelDrawMode && channelDrawPts.length > 0) {
        const hover = channelHoverRef.current;
        const p1 = channelDrawPts[0];
        const l1 = timeToLogical(p1.time);
        const x1 = tsScale.logicalToCoordinate(l1 as Logical);
        const y1 = series.priceToCoordinate(p1.price);

        if (channelDrawPts.length === 1 && hover && x1 !== null && y1 !== null) {
          const hx = tsScale.logicalToCoordinate(hover.logical as Logical);
          const hy = series.priceToCoordinate(hover.price);
          if (hx !== null && hy !== null) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, plotW, cssH);
            ctx.clip();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = '#1D4ED8';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(Number(x1), Number(y1));
            ctx.lineTo(Number(hx), Number(hy));
            ctx.stroke();
            ctx.restore();
          }
        } else if (channelDrawPts.length === 2) {
          const p2 = channelDrawPts[1];
          const l2 = timeToLogical(p2.time);
          if (Math.abs(l2 - l1) >= 0.01 && hover) {
            const slope = (p2.price - p1.price) / (l2 - l1);
            const base = (l: number) => p1.price + slope * (l - l1);
            const offset = hover.price - base(hover.logical);
            drawParallelChannel(
              Math.min(l1, l2, hover.logical),
              Math.max(l1, l2, hover.logical, lastIdx) + 10,
              (l) => base(l) + Math.max(0, offset),
              (l) => base(l) + Math.min(0, offset),
              'rgba(250, 204, 21, 0.14)',
              '#2563EB',
              '预览',
              true
            );
          }
        }

        for (const pt of channelDrawPts) {
          const px = tsScale.logicalToCoordinate(timeToLogical(pt.time) as Logical);
          const py = series.priceToCoordinate(pt.price);
          if (px !== null && py !== null && Number(px) <= plotW) {
            ctx.save();
            ctx.fillStyle = '#F05C00';
            ctx.strokeStyle = '#FCF9F2';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(Number(px), Number(py), 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // 2. TradingView Long/Short Risk-Reward Ruler Box
    if (rrTool?.enabled && rrTool.entry > 0 && rrTool.stop > 0 && rrTool.target > 0) {
      const yEntry = series.priceToCoordinate(rrTool.entry);
      const yStop = series.priceToCoordinate(rrTool.stop);
      const yTarget = series.priceToCoordinate(rrTool.target);
      if (yEntry !== null && yStop !== null && yTarget !== null) {
        const boxX = Math.max(90, cssW * 0.28);
        const boxW = Math.min(340, cssW * 0.44);

        // Profit zone (Red-Up tint)
        const pTop = Math.min(yEntry, yTarget);
        const pH = Math.max(4, Math.abs(yTarget - yEntry));
        ctx.fillStyle = 'rgba(217, 56, 41, 0.10)';
        ctx.fillRect(boxX, pTop, boxW, pH);
        ctx.strokeStyle = 'rgba(217, 56, 41, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(boxX, pTop, boxW, pH);

        // Risk/Stop zone (Emerald tint)
        const sTop = Math.min(yEntry, yStop);
        const sH = Math.max(4, Math.abs(yStop - yEntry));
        ctx.fillStyle = 'rgba(14, 143, 91, 0.10)';
        ctx.fillRect(boxX, sTop, boxW, sH);
        ctx.strokeStyle = 'rgba(14, 143, 91, 0.65)';
        ctx.strokeRect(boxX, sTop, boxW, sH);

        // Entry mid line
        ctx.strokeStyle = '#141413';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(boxX, yEntry);
        ctx.lineTo(boxX + boxW, yEntry);
        ctx.stroke();

        const riskDist = Math.abs(rrTool.entry - rrTool.stop);
        const rewDist = Math.abs(rrTool.target - rrTool.entry);
        const rrRatio = riskDist > 0 ? rewDist / riskDist : 0;
        const stopPct = (riskDist / rrTool.entry) * 100;
        const rewPct = (rewDist / rrTool.entry) * 100;

        drawPill(
          `止盈 $${fmtPrice(rrTool.target)} (+${rewPct.toFixed(1)}%)`,
          boxX + boxW / 2 - 75,
          yTarget,
          '#B91C1C',
          'rgba(252, 249, 242, 0.96)',
          'rgba(217, 56, 41, 0.60)'
        );
        drawPill(
          `${rrTool.side === 'LONG' ? '多头' : '空头'} 盈亏比 ${rrRatio.toFixed(2)} : 1`,
          boxX + 8,
          yEntry,
          '#F8F3E7',
          '#141413',
          '#141413'
        );
        drawPill(
          `止损 $${fmtPrice(rrTool.stop)} (-${stopPct.toFixed(1)}%)`,
          boxX + boxW / 2 - 75,
          yStop,
          '#0E8F5B',
          'rgba(252, 249, 242, 0.96)',
          'rgba(14, 143, 91, 0.60)'
        );
      }
    }

    // 3. Shift + Click Price & Bar Measure Ruler
    if (measurePts && measurePts.length > 0) {
      const a = measurePts[0];
      const xA = mainChart.timeScale().timeToCoordinate(a.time as UTCTimestamp);
      const yA = series.priceToCoordinate(a.price);
      if (xA !== null && yA !== null) {
        ctx.fillStyle = '#F05C00';
        ctx.beginPath();
        ctx.arc(xA, yA, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FCF9F2';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (measurePts.length === 1) {
          drawPill(
            `起点 $${fmtPrice(a.price)} · 请再点选终点`,
            xA + 10,
            yA - 14,
            '#141413',
            'rgba(252, 249, 242, 0.96)',
            '#F05C00'
          );
        } else {
          const b = measurePts[1];
          const xB = mainChart.timeScale().timeToCoordinate(b.time as UTCTimestamp);
          const yB = series.priceToCoordinate(b.price);
          if (xB !== null && yB !== null) {
            const leftX = Math.min(xA, xB);
            const topY = Math.min(yA, yB);
            const w = Math.max(4, Math.abs(xB - xA));
            const h = Math.max(4, Math.abs(yB - yA));

            ctx.fillStyle = 'rgba(240, 92, 0, 0.09)';
            ctx.fillRect(leftX, topY, w, h);
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = '#F05C00';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(leftX, topY, w, h);
            ctx.beginPath();
            ctx.moveTo(xA, yA);
            ctx.lineTo(xB, yB);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = '#141413';
            ctx.beginPath();
            ctx.arc(xB, yB, 5, 0, Math.PI * 2);
            ctx.fill();

            const pct = a.price > 0 ? ((b.price - a.price) / a.price) * 100 : 0;
            const bars = Math.abs(b.index - a.index) + 1;
            const days = Math.abs(b.time - a.time) / 86400;
            const spanTxt = days >= 1 ? `约 ${days.toFixed(1)} 天` : `约 ${(days * 24).toFixed(1)} 小时`;
            const summary = `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% | ${bars} 根K线 (${spanTxt})`;
            drawPill(
              summary,
              leftX + w / 2 - 90,
              Math.max(20, topY - 14),
              pct >= 0 ? '#D93829' : '#0E8F5B',
              'rgba(252, 249, 242, 0.96)',
              '#F05C00'
            );
          }
        }
      }
    }

    // 4. Dual MA Endpoint Badges (EMA20 / EMA60 末端圆点 + 抗碰撞直读标签)
    if (
      layers.dual_ma &&
      data?.analysis.dual_ma?.fast_line?.length &&
      data.analysis.dual_ma.slow_line?.length
    ) {
      const fastPt = data.analysis.dual_ma.fast_line[data.analysis.dual_ma.fast_line.length - 1];
      const slowPt = data.analysis.dual_ma.slow_line[data.analysis.dual_ma.slow_line.length - 1];
      const tsScale = mainChart.timeScale();
      const xFast = tsScale.timeToCoordinate(fastPt.time as UTCTimestamp);
      const yFast = series.priceToCoordinate(fastPt.value);
      const xSlow = tsScale.timeToCoordinate(slowPt.time as UTCTimestamp);
      const ySlow = series.priceToCoordinate(slowPt.value);

      if (xFast !== null && yFast !== null && xSlow !== null && ySlow !== null) {
        const nxFast = Number(xFast);
        const nyFast = Number(yFast);
        const nxSlow = Number(xSlow);
        const nySlow = Number(ySlow);
        const maTag = data.analysis.dual_ma.ma_type.toUpperCase();
        const fastLabel = `${maTag}${data.analysis.dual_ma.fast_period}`;
        const slowLabel = `${maTag}${data.analysis.dual_ma.slow_period}`;

        const drawEndpointDot = (x: number, y: number, fill: string, stroke: string, strokeW = 1.5) => {
          if (x < 0 || x > cssW - 10 || y < 0 || y > cssH) return;
          ctx.save();
          ctx.fillStyle = fill;
          ctx.strokeStyle = stroke;
          ctx.lineWidth = strokeW;
          ctx.beginPath();
          ctx.arc(x, y, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        };

        drawEndpointDot(nxSlow, nySlow, '#2563EB', '#FCF9F2', 1.5);
        drawEndpointDot(nxFast, nyFast, '#FACC15', '#854D0E', 1.8);

        if (nxFast >= 0 && nxFast <= cssW - 10) {
          let pillYFast = nyFast;
          let pillYSlow = nySlow;
          if (Math.abs(nyFast - nySlow) < 20) {
            const mid = (nyFast + nySlow) / 2;
            if (nyFast <= nySlow) {
              pillYFast = mid - 11;
              pillYSlow = mid + 11;
            } else {
              pillYFast = mid + 11;
              pillYSlow = mid - 11;
            }
          }
          const labelX = Math.min(cssW - 64, Math.max(12, nxFast + 8));
          drawPill(slowLabel, labelX, pillYSlow, '#FFFFFF', '#2563EB', '#1D4ED8');
          drawPill(fastLabel, labelX, pillYFast, '#422006', '#FACC15', '#A16207');
        }
      }
    }

    // 5. Render deferred labels in strict priority order so EMA20/EMA60 stay anchored & nothing overlaps
    for (const p of pendingVpvrLabels) {
      drawPill(p.text, p.x, p.y, p.fg, p.bg, p.border, p.alignRight);
    }
    for (const p of pendingFibLabels) {
      drawPill(p.text, p.x, p.y, p.fg, p.bg, p.border, p.alignRight);
    }
    for (const p of pendingFvgLabels) {
      drawPill(p.text, p.x, p.y, p.fg, p.bg, p.border, p.alignRight);
    }
    for (const p of pendingChannelLabels) {
      drawPill(p.text, p.x, p.y, p.fg, p.bg, p.border, p.alignRight);
    }
  }, [data, interval, layers.dual_ma, layers.vpvr, layers.fvg, layers.bull_band, layers.fib, layers.projection, layers.channel, activePlanSide, manualChannel, channelDrawMode, channelDrawPts, compact, rrTool, measurePts, lang]);

  // Schedule HUD Canvas redraws on zoom/pan/scale/data updates
  useEffect(() => {
    const mainChart = mainChartRef.current;
    const container = mainContainerRef.current;
    let raf = 0;
    const scheduleDraw = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = window.requestAnimationFrame(drawHud);
    };
    scheduleDraw();

    if (!mainChart || !container) {
      return () => {
        if (raf) window.cancelAnimationFrame(raf);
      };
    }

    const onRange = () => scheduleDraw();
    const onPointerMove = (e: PointerEvent) => {
      if (channelDrawModeRef.current && candleSeriesRef.current) {
        const rect = container.getBoundingClientRect();
        const relX = e.clientX - rect.left;
        const relY = e.clientY - rect.top;
        const logical = mainChart.timeScale().coordinateToLogical(relX);
        const price = candleSeriesRef.current.coordinateToPrice(relY);
        if (logical !== null && price !== null && Number.isFinite(logical) && Number.isFinite(price) && price > 0) {
          channelHoverRef.current = { logical: Number(logical), price: Number(price) };
          scheduleDraw();
          return;
        }
      }
      if (e.buttons !== 0) scheduleDraw();
    };
    mainChart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    container.addEventListener('wheel', scheduleDraw, { passive: true });
    container.addEventListener('pointerup', scheduleDraw);
    container.addEventListener('pointermove', onPointerMove, { passive: true });

    const ro = new ResizeObserver(scheduleDraw);
    ro.observe(container);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      try {
        mainChart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      } catch {
        // ignore if destroyed
      }
      container.removeEventListener('wheel', scheduleDraw);
      container.removeEventListener('pointerup', scheduleDraw);
      container.removeEventListener('pointermove', onPointerMove);
      ro.disconnect();
    };
  }, [drawHud]);

  // Relative strength badge vs compare benchmark
  const compareDeltaText = useMemo(() => {
    if (!layers.compare || !compareCandles?.length || !data?.candles?.length) return '';
    const mainC = data.candles;
    const startIdx = Math.max(0, mainC.length - 120);
    const cmpSorted = [...compareCandles].sort((a, b) => a.time - b.time);
    let ptr = 0;
    let baseM = 0;
    let baseC = 0;
    let lastC = 0;
    for (let i = startIdx; i < mainC.length; i++) {
      const b = mainC[i];
      while (ptr + 1 < cmpSorted.length && cmpSorted[ptr + 1].time <= b.time) ptr++;
      const cb = cmpSorted[ptr];
      if (!cb || Math.abs(cb.time - b.time) > 172800) continue;
      if (!baseM) {
        baseM = b.close;
        baseC = cb.close;
      }
      lastC = cb.close;
    }
    if (!baseM || !baseC || !lastC) return '';
    const lastM = mainC[mainC.length - 1].close;
    const retM = ((lastM - baseM) / baseM) * 100;
    const retC = ((lastC - baseC) / baseC) * 100;
    const diff = retM - retC;
    return `vs ${compareSymbol}: ${diff >= 0 ? '领涨 +' : '跑输 '}${diff.toFixed(1)}%`;
  }, [layers.compare, compareCandles, compareSymbol, data]);

  // Overlay Chart Price Alerts (#ffd400 dashed) & Paper Trade Position (#38bdf8 solid)
  useEffect(() => {
    const series = candleSeriesRef.current;
    if (!series) return;
    for (const line of alertLinesRef.current) {
      try {
        series.removePriceLine(line);
      } catch {
        // ignore if series was already recreated
      }
    }
    alertLinesRef.current = [];

    const curSym = data?.meta?.symbol || '';
    const curMkt = data?.meta?.market;
    for (const al of alerts) {
      if (!al.active || al.symbol !== curSym || (curMkt && al.market !== curMkt)) continue;
      const dirLabel = al.direction === 'above' ? (lang === 'zh' ? '上穿' : 'Above') : (lang === 'zh' ? '下破' : 'Below');
      const line = series.createPriceLine({
        price: al.targetPrice,
        color: '#F05C00',
        lineWidth: 2,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: `${dirLabel} ${fmtPrice(al.targetPrice)}`,
      });
      alertLinesRef.current.push(line);
    }

    if (paperPosition && paperPosition.entryPrice > 0) {
      const sideLabel =
        paperPosition.side === 'LONG'
          ? lang === 'zh'
            ? '模拟多单均价'
            : 'Paper Long'
          : lang === 'zh'
            ? '模拟空单均价'
            : 'Paper Short';
      const posLine = series.createPriceLine({
        price: paperPosition.entryPrice,
        color: '#1D4ED8',
        lineWidth: 2,
        lineStyle: LineStyle.Solid,
        axisLabelVisible: true,
        title: `${sideLabel} ${fmtPrice(paperPosition.entryPrice)}`,
      });
      alertLinesRef.current.push(posLine);
    }

    // Keep HL liq walls visually dashed on chart without crowding the 8-label right price axis
    if (liqOverlay?.upper && liqOverlay.upper.price > 0) {
      const uLine = series.createPriceLine({
        price: liqOverlay.upper.price,
        color: 'rgba(217, 56, 41, 0.55)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: liqOverlay.upper.label,
      });
      alertLinesRef.current.push(uLine);
    }

    if (liqOverlay?.lower && liqOverlay.lower.price > 0) {
      const lLine = series.createPriceLine({
        price: liqOverlay.lower.price,
        color: 'rgba(14, 143, 91, 0.55)',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: false,
        title: liqOverlay.lower.label,
      });
      alertLinesRef.current.push(lLine);
    }
  }, [data, interval, layers, activePlanSide, alerts, paperPosition, liqOverlay, lang]);

  const handleResetView = () => {
    const mainChart = mainChartRef.current;
    if (!mainChart || !data?.candles.length) return;
    activePaneRef.current = 'main';
    setActiveRangeKey(interval === '1w' && data.candles.length >= 250 ? '5y' : '');
    mainChart.priceScale('right').applyOptions({ autoScale: true });
    const defBars = getDefaultVisibleBars(interval);
    if (data.candles.length > defBars) {
      mainChart.timeScale().setVisibleLogicalRange({
        from: data.candles.length - defBars,
        to: data.candles.length + 10,
      });
    } else {
      mainChart.timeScale().fitContent();
    }
  };

  const rangePresets = useMemo(() => getRangePresets(interval), [interval]);

  const sixMaStatus = useMemo(() => {
    if (!layers.six_ma || !data?.candles || data.candles.length < 25) return null;
    const candles = data.candles;
    const ma20 = computeSma(candles, 20);
    const ema20 = computeEma(candles, 20);
    const ma60 = computeSma(candles, 60);
    const ema60 = computeEma(candles, 60);
    const ma120 = computeSma(candles, 120);
    const ema120 = computeEma(candles, 120);

    const lastOf = (arr: { value: number }[]) => (arr.length ? arr[arr.length - 1].value : null);
    const atBack = (arr: { value: number }[], back: number) =>
      arr.length > back ? arr[arr.length - 1 - back].value : null;

    const close = candles[candles.length - 1].close;
    const prevClose = candles.length > 5 ? candles[candles.length - 6].close : close;
    const e20 = lastOf(ema20);
    const m20 = lastOf(ma20);
    const e60 = lastOf(ema60);
    const m60 = lastOf(ma60);
    const e120 = candles.length >= 120 ? lastOf(ema120) : null;
    const m120 = candles.length >= 120 ? lastOf(ma120) : null;

    const curVals = [e20, m20, e60, m60, e120, m120].filter((v): v is number => v !== null && v > 0);
    if (curVals.length < 2 || !close || !e20 || !e60) return null;

    const spreadPct = ((Math.max(...curVals) - Math.min(...curVals)) / close) * 100;
    const prevVals = [
      atBack(ema20, 5),
      atBack(ma20, 5),
      atBack(ema60, 5),
      atBack(ma60, 5),
      candles.length >= 125 ? atBack(ema120, 5) : null,
      candles.length >= 125 ? atBack(ma120, 5) : null,
    ].filter((v): v is number => v !== null && v > 0);
    const prevSpreadPct =
      prevVals.length >= 2 && prevClose > 0
        ? ((Math.max(...prevVals) - Math.min(...prevVals)) / prevClose) * 100
        : spreadPct;

    const recent = candles.slice(-14);
    const atrPct =
      recent.reduce((acc, c) => acc + ((c.high - c.low) / Math.max(c.close, 1e-9)) * 100, 0) /
      Math.max(1, recent.length);
    const denseThresh = Math.max(2.2, atrPct * 1.8);
    const dist20 = ((close - e20) / e20) * 100;
    const bullOrder = e20 > e60 && (e120 === null || e60 > e120) && close > e20;
    const bearOrder = e20 < e60 && (e120 === null || e60 < e120) && close < e20;

    let kind: 'dense' | 'bull_fan' | 'bear_fan' | 'transition' = 'transition';
    let labelZh = spreadPct < prevSpreadPct ? '🔄 均线收拢 · 趋向密集' : '⚖️ 均线过渡 · 缠绕修整';
    let labelEn = spreadPct < prevSpreadPct ? '🔄 Converging' : '⚖️ MA Transition';

    if (spreadPct <= denseThresh) {
      kind = 'dense';
      labelZh = '⚡ 均线密集 · 变盘蓄势';
      labelEn = '⚡ MA Coiling';
    } else if (bullOrder && spreadPct >= prevSpreadPct * 0.98) {
      kind = 'bull_fan';
      const overExt = dist20 > Math.max(8, atrPct * 3.5);
      labelZh = overExt ? '🚀 多头发散 · 乖离大勿追' : '🚀 多头发散 · 顺势持多';
      labelEn = overExt ? '🚀 Overextended Bull' : '🚀 Bull Expansion';
    } else if (bearOrder && spreadPct >= prevSpreadPct * 0.98) {
      kind = 'bear_fan';
      const overExt = dist20 < -Math.max(8, atrPct * 3.5);
      labelZh = overExt ? '🔻 空头发散 · 超跌防反抽' : '🔻 空头发散 · 顺势偏空';
      labelEn = overExt ? '🔻 Oversold Bear' : '🔻 Bear Expansion';
    }

    return {
      kind,
      labelZh,
      labelEn,
      spreadPct,
      ema20: e20,
      ema60: e60,
      ema120: e120,
    };
  }, [layers.six_ma, data?.candles]);

  const handleSelectRange = (days: number | 'ALL', key: string) => {
    const mainChart = mainChartRef.current;
    const candles = data?.candles;
    if (!mainChart || !candles?.length) return;
    activePaneRef.current = 'main';
    setActiveRangeKey(key);
    mainChart.priceScale('right').applyOptions({ autoScale: true });
    if (days === 'ALL') {
      mainChart.timeScale().setVisibleLogicalRange({
        from: 0,
        to: candles.length + 10,
      });
      return;
    }
    const lastTs = candles[candles.length - 1].time;
    const cutoff = lastTs - days * 86400;
    let idx = candles.findIndex((c) => c.time >= cutoff);
    if (idx < 0) idx = 0;
    mainChart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, idx - 2),
      to: candles.length + 10,
    });
  };

  const decision = data?.analysis.decision;
  const effPlanSide: 'bull' | 'bear' = activePlanSide;
  const isBullForbidden = Boolean(
    decision && (decision.permission === 'SHORT_ONLY' || decision.permission === 'NONE')
  );
  const isBearForbidden = Boolean(
    decision && (decision.permission === 'LONG_ONLY' || decision.permission === 'NONE')
  );
  const isCounterTrendPlan =
    (effPlanSide === 'bull' && isBullForbidden) || (effPlanSide === 'bear' && isBearForbidden);
  const isPreviewPlan = isCounterTrendPlan || (decision ? decision.plan_status === 'preview' : false);
  const permLabelZh =
    decision?.permission === 'SHORT_ONLY'
      ? '仅允许做空'
      : decision?.permission === 'LONG_ONLY'
      ? '仅允许做多'
      : decision?.permission === 'NONE'
      ? '空仓观望'
      : '双向轻仓';
  const activePlan: TradePlan | undefined =
    effPlanSide === 'bull' ? data?.analysis.plans?.bull_plan : data?.analysis.plans?.bear_plan;

  useEffect(() => {
    const pts: number[] = [];
    const lastClose = data?.candles?.length ? data.candles[data.candles.length - 1].close : 0;
    const spot = data?.meta?.price || lastClose;
    if (spot > 0) pts.push(spot);
    if (layers.dual_ma && data?.analysis?.dual_ma) {
      const f = data.analysis.dual_ma.fast_line;
      const s = data.analysis.dual_ma.slow_line;
      if (f?.length && f[f.length - 1].value > 0) pts.push(f[f.length - 1].value);
      if (s?.length && s[s.length - 1].value > 0) pts.push(s[s.length - 1].value);
    }
    const plan =
      activePlanSide === 'bull' ? data?.analysis?.plans?.bull_plan : data?.analysis?.plans?.bear_plan;
    if (plan) {
      for (const v of [plan.entry_low, plan.entry_high, plan.stop_loss, plan.t1, plan.t2]) {
        if (typeof v === 'number' && v > 0) pts.push(v);
      }
    }
    staticSnapRef.current = pts;
  }, [data, layers.dual_ma, activePlanSide]);

  const stepSec = INTERVAL_STEP_SEC[interval] || 3600;
  const lastCandle = data?.candles.length ? data.candles[data.candles.length - 1] : null;
  const isCrosshairPick = pickAlertMode || !!rrTool?.pickField || !!calcPickField || channelDrawMode || measureMode || shiftHeld;

  const activeChips: Array<{ key: keyof LayerToggles; label: string; color: string; color2?: string }> = [];
  if (layers.dual_ma && data?.analysis.dual_ma) {
    activeChips.push({
      key: 'dual_ma',
      label: `${data.analysis.dual_ma.ma_type.toUpperCase()} ${data.analysis.dual_ma.fast_period}/${data.analysis.dual_ma.slow_period}`,
      color: '#FACC15',
      color2: '#2563EB',
    });
  }
  if (layers.six_ma) activeChips.push({ key: 'six_ma', label: lang === 'zh' ? '6线 20/60/120' : '6-MA 20/60/120', color: '#9333EA', color2: '#EAB308' });
  if (layers.ma5) activeChips.push({ key: 'ma5', label: 'MA5', color: '#2563EB' });
  if (layers.ma10) activeChips.push({ key: 'ma10', label: 'MA10', color: '#D97706' });
  if (layers.ma20) activeChips.push({ key: 'ma20', label: 'MA20', color: '#0D9488' });
  if (layers.ma60) activeChips.push({ key: 'ma60', label: 'MA60', color: '#9333EA' });
  if (layers.ma120) activeChips.push({ key: 'ma120', label: 'MA120', color: '#4F46E5' });
  if (layers.ma200) activeChips.push({ key: 'ma200', label: 'MA200', color: '#BE123C' });
  if (layers.boll) activeChips.push({ key: 'boll', label: 'BOLL(20,2)', color: '#0284C7' });
  if (layers.bull_band) activeChips.push({ key: 'bull_band', label: lang === 'zh' ? '牛熊20带' : '20 Band', color: '#D93829' });
  if (layers.vwap) activeChips.push({ key: 'vwap', label: 'VWAP', color: '#1D4ED8' });
  if (layers.volume) activeChips.push({ key: 'volume', label: lang === 'zh' ? '成交量' : 'Vol', color: '#0E8F5B' });
  if (layers.vpvr) activeChips.push({ key: 'vpvr', label: 'VPVR', color: '#D95000' });
  if (layers.fvg) activeChips.push({ key: 'fvg', label: 'FVG', color: '#B91C1C' });
  if (layers.absorption) activeChips.push({ key: 'absorption', label: lang === 'zh' ? '吸筹扫损' : 'Absorb', color: '#D93829' });
  if (layers.fib) activeChips.push({ key: 'fib', label: 'Fib', color: '#7E22CE' });
  if (layers.projection) activeChips.push({ key: 'projection', label: lang === 'zh' ? '预测路径' : 'Projection', color: '#D93829', color2: '#0E8F5B' });
  if (layers.channel) activeChips.push({ key: 'channel', label: lang === 'zh' ? '自动通道' : 'Auto Ch', color: '#2563EB', color2: '#FACC15' });
  if (layers.compare) activeChips.push({ key: 'compare', label: `vs ${compareSymbol}`, color: '#7E22CE' });
  if (layers.strokes) activeChips.push({ key: 'strokes', label: lang === 'zh' ? '笔' : 'Strokes', color: '#BE185D' });
  if (layers.centers) activeChips.push({ key: 'centers', label: lang === 'zh' ? '中枢' : 'Centers', color: '#0E8F5B' });

  return (
    <div className={`chart-panel ${compact ? 'compact' : ''} ${isCrosshairPick ? 'pick-alert-cursor' : ''}`}>
      {/* Top OHLC + Dual MA Readout (Direct DOM refs — 0ms zero re-render crosshair scrub) */}
      <div className="ohlc-bar">
        <span className="ohlc-time" ref={ohlcTimeRef}>
          {lastCandle ? new Date(lastCandle.time * 1000).toLocaleString('zh-CN', { hour12: false }) : '--'}
        </span>
        <span>
          {lang === 'zh' ? '开' : 'O'} <b ref={ohlcOpenRef}>{lastCandle ? fmtPrice(lastCandle.open) : '--'}</b>
        </span>
        <span>
          {lang === 'zh' ? '高' : 'H'} <b className="bull" ref={ohlcHighRef}>{lastCandle ? fmtPrice(lastCandle.high) : '--'}</b>
        </span>
        <span>
          {lang === 'zh' ? '低' : 'L'} <b className="bear" ref={ohlcLowRef}>{lastCandle ? fmtPrice(lastCandle.low) : '--'}</b>
        </span>
        <span>
          {lang === 'zh' ? '收' : 'C'} <b ref={ohlcCloseRef}>{lastCandle ? fmtPrice(lastCandle.close) : '--'}</b>
        </span>
        {layers.dual_ma && data?.analysis.dual_ma && (
          <span className="ma-readout">
            <span className="ma-fast">
              {data.analysis.dual_ma.ma_type.toUpperCase()}
              {data.analysis.dual_ma.fast_period}: {fmtPrice(data.analysis.dual_ma.fast_val)}
            </span>
            <span className="ma-slow">
              {data.analysis.dual_ma.ma_type.toUpperCase()}
              {data.analysis.dual_ma.slow_period}: {fmtPrice(data.analysis.dual_ma.slow_val)}
            </span>
          </span>
        )}
        {layers.six_ma && sixMaStatus && (
          <span
            className={`six-ma-readout ${sixMaStatus.kind}`}
            title={`EMA20 ${fmtPrice(sixMaStatus.ema20)} / EMA60 ${fmtPrice(sixMaStatus.ema60)}${
              sixMaStatus.ema120 !== null ? ` / EMA120 ${fmtPrice(sixMaStatus.ema120)}` : ''
            }`}
          >
            {lang === 'zh' ? sixMaStatus.labelZh : sixMaStatus.labelEn} ·{' '}
            {lang === 'zh' ? '带宽 ' : 'Band '}
            {sixMaStatus.spreadPct.toFixed(1)}%
          </span>
        )}
        {layers.bull_band && data?.analysis.bull_band && data.analysis.bull_band.ema_val > 0 && (
          <span
            className={`bull-band-readout ${
              data.analysis.bull_band.state.startsWith('bull')
                ? 'bull'
                : data.analysis.bull_band.state === 'inside_band'
                ? 'warn'
                : 'bear'
            }`}
          >
            🌈 {lang === 'zh' ? '牛熊20带' : '20 Band'}: EMA20 {fmtPrice(data.analysis.bull_band.ema_val)} / MA20{' '}
            {fmtPrice(data.analysis.bull_band.sma_val)} ·{' '}
            {lang === 'zh' ? data.analysis.bull_band.label_zh : data.analysis.bull_band.label_en}
          </span>
        )}
        {layers.vwap && data?.analysis.vwap && data.analysis.vwap.current > 0 && (
          <span className="ma-vwap">
            VWAP: {fmtPrice(data.analysis.vwap.current)} ({data.analysis.vwap.dist_pct >= 0 ? '+' : ''}
            {data.analysis.vwap.dist_pct.toFixed(2)}%)
          </span>
        )}
        {compareDeltaText && (
          <span className="compare-delta-pill">{compareDeltaText}</span>
        )}
        <BarCloseTimer
          lastTime={lastCandle?.time}
          stepSec={stepSec}
          isUs={data?.meta.market === 'us'}
          lang={lang}
        />
        <div className="range-quick-group" role="group" aria-label={lang === 'zh' ? '视野范围' : 'Time Range'}>
          {rangePresets.map((p) => (
            <button
              key={p.key}
              className={`range-quick-btn ${activeRangeKey === p.key ? 'active' : ''}`}
              onClick={() => handleSelectRange(p.days, p.key)}
              title={lang === 'zh' ? `切换显示最近 ${p.labelZh}` : `Show ${p.labelEn}`}
            >
              {lang === 'zh' ? p.labelZh : p.labelEn}
            </button>
          ))}
        </div>
        <button className="btn-reset-view" onClick={handleResetView} title="Reset Chart Zoom">
          {lang === 'zh' ? '重置视图' : 'Reset View'}
        </button>
        {onToggleExpand && (
          <button
            className={`btn-expand-chart ${chartExpanded ? 'active' : ''}`}
            onClick={onToggleExpand}
            title={lang === 'zh' ? '切换全屏看盘' : 'Toggle Expand Chart'}
          >
            {chartExpanded
              ? lang === 'zh'
                ? '退出全屏'
                : 'Exit Full'
              : lang === 'zh'
              ? '全屏看盘'
              : 'Expand'}
          </button>
        )}
      </div>

      {/* Main K-line Chart + Watermark + Floating Plan Card */}
      <div className="main-chart-wrap">
        <div className="chart-watermark">
          <div className="wm-sym">{data?.meta.symbol || 'BTCUSDT'}</div>
          <div className="wm-sub">DUAL-MA TRADING DESK</div>
        </div>

        {/* IBKR / TradingView Floating Active Indicator Pills */}
        {!compact && (onToggleLayer || onOpenIndicators) && (
          <div className="chart-ind-pills">
            {activeChips.map((ch) => (
              <span key={ch.key} className="cip-chip">
                <i
                  className="cip-dot"
                  style={{
                    background: ch.color,
                    border: ch.color === '#FACC15' ? '1px solid #A16207' : undefined,
                  }}
                />
                {ch.color2 && <i className="cip-dot" style={{ background: ch.color2 }} />}
                <span>{ch.label}</span>
                {onToggleLayer && (
                  <button
                    type="button"
                    className="cip-x"
                    onClick={() => onToggleLayer(ch.key)}
                    title={lang === 'zh' ? `移除 ${ch.label}` : `Remove ${ch.label}`}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
            {manualChannel && (
              <span className="cip-chip">
                <i className="cip-dot" style={{ background: '#1D4ED8' }} />
                <i className="cip-dot" style={{ background: '#FACC15', border: '1px solid #A16207' }} />
                <span>{lang === 'zh' ? '手画通道' : 'Manual Ch'}</span>
                {onClearManualChannel && (
                  <button
                    type="button"
                    className="cip-x"
                    onClick={onClearManualChannel}
                    title={lang === 'zh' ? '清除手画通道' : 'Clear manual channel'}
                  >
                    ×
                  </button>
                )}
              </span>
            )}
            {onOpenIndicators && (
              <button
                type="button"
                className="cip-add"
                onClick={onOpenIndicators}
                title={lang === 'zh' ? '打开 fx 指标库' : 'Open Indicator Library'}
              >
                + fx {lang === 'zh' ? '指标' : 'Indicators'}
              </button>
            )}
          </div>
        )}

        <div ref={mainContainerRef} className="chart-canvas" />
        <canvas ref={hudCanvasRef} className="chart-hud-canvas" />

        {pickAlertMode && (
          <div className="chart-pick-alert-banner">
            {lang === 'zh'
              ? '🎯 点击 K线图任意价位即可立即创建金色预警线 (ESC取消)'
              : '🎯 Click anywhere on the chart to set a Price Alert'}
          </div>
        )}

        {!pickAlertMode && rrTool?.pickField && (
          <div className="chart-pick-alert-banner">
            {lang === 'zh'
              ? `📐 请点击 K线图设定盈亏比尺的「${rrTool.pickField === 'entry' ? '入场价' : rrTool.pickField === 'stop' ? '止损价' : '止盈目标'}」`
              : `📐 Click chart to set R:R ${rrTool.pickField}`}
          </div>
        )}

        {!pickAlertMode && !rrTool?.pickField && calcPickField && (
          <div className="chart-pick-alert-banner calc-pick">
            <span>
              {lang === 'zh'
                ? `🎯 点击右侧价格轴或 K 线任意价位 → 填入开单计算器「${
                    calcPickField === 'entry'
                      ? '入场价'
                      : calcPickField === 'stop'
                      ? '认错价'
                      : calcPickField === 'tp1'
                      ? 'TP1'
                      : 'TP2'
                  }」(ESC 取消)`
                : `🎯 Click right price axis or chart to fill ${calcPickField.toUpperCase()} (ESC to cancel)`}
            </span>
            {onCancelCalcPick && (
              <button
                type="button"
                className="cpb-cancel"
                onClick={onCancelCalcPick}
                title={lang === 'zh' ? '取消取价' : 'Cancel'}
              >
                ×
              </button>
            )}
          </div>
        )}

        {!pickAlertMode && !rrTool?.pickField && !calcPickField && channelDrawMode && (
          <div className="chart-pick-alert-banner calc-pick">
            <span>
              {channelDrawPts.length === 0
                ? '📐 画平行通道 (1/3)：点击趋势线起点（如第 1 个低点/高点）· ESC 退出'
                : channelDrawPts.length === 1
                ? '📐 画平行通道 (2/3)：点击趋势线第 2 点确定斜率'
                : '📐 画平行通道 (3/3)：点击对侧高/低点确定通道宽度'}
            </span>
            {onCancelChannelDraw && (
              <button
                type="button"
                className="cpb-cancel"
                onClick={onCancelChannelDraw}
                title={lang === 'zh' ? '取消画通道' : 'Cancel'}
              >
                ×
              </button>
            )}
          </div>
        )}

        {!pickAlertMode && !rrTool?.pickField && !calcPickField && !channelDrawMode && measureMode && (
          <div className="chart-pick-alert-banner measure">
            {measurePts.length === 0
              ? '📏 测距尺模式：依次点击起点与终点测算涨跌幅与磨底天数 (ESC退出)'
              : measurePts.length === 1
              ? '📏 已定起点，请点击第 2 个位置完成测距'
              : '📏 测距完成（点击图上重新测，按 ESC 清除）'}
          </div>
        )}

        {(layers.vpvr || layers.fvg || layers.absorption || layers.bull_band) && !compact && (
          <div className={`vpvr-guide-card ${vpvrNoteCollapsed ? 'collapsed' : ''}`}>
            <button
              type="button"
              className="vpvr-guide-toggle"
              onClick={() => {
                setVpvrNoteCollapsed((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem('obs_vpvr_note_collapsed', next ? '1' : '0');
                  } catch {
                    // ignore
                  }
                  return next;
                });
              }}
            >
              <span>💡 筹码峰 / FVG缺口 / 主力吸筹 看盘注释</span>
              <span>{vpvrNoteCollapsed ? '▾' : '▴'}</span>
            </button>
            {!vpvrNoteCollapsed && (
              <div className="vpvr-guide-body">
                <div>
                  <b className="gold">🟡 金色最长柱 (POC 庄家成本峰)</b>：当前画面成交最密集的价格。K线在它上面就是铁底支撑；在它下面就是套牢压力墙。
                </div>
                <div>
                  <b className="sky">🟦 高亮带 (VAH上沿 ~ VAL下沿)</b>：70% 真实资金扎堆的震荡箱体。放量站上 VAH 易走主升，跌破 VAL 防跳水。
                </div>
                <div>
                  <b className="cyan">🕳️ 最短凹槽 (筹码真空区)</b>：挂单极薄的空白价格带，一旦冲进去常像滑雪一样滑行极快。
                </div>
                <div>
                  <b className="bull">📦 红/绿横带 (机构缺口 FVG)</b>：主力急拉/急砸留下的未成交失衡区，价格极易像磁铁一样回抽修补，完全补完自动消失。
                </div>
                <div>
                  <b className="gold">🧲 扫损吸筹 / 🔨 诱多派发</b>：放量刺破前低/前高止损池后迅速收长影线拉回，往往代表主力承接吸筹或诱多砸盘。
                </div>
                <div>
                  <b className="bull">🌈 牛熊20带 (EMA20 + MA20)</b>：红线 EMA20 + 青绿线 MA20 组成机构中期成本云带；周线价格站上双20带且同步向上拐头，常见主升牛市启动。
                </div>
              </div>
            )}
          </div>
        )}

        {measurePts.length === 2 && onClearMeasure && (
          <button type="button" className="btn-clear-measure" onClick={onClearMeasure}>
            × 清除测距
          </button>
        )}

        {loading && (
          <div className="chart-loading-pill">
            <span>
              {lang === 'zh'
                ? `⏳ 正在同步 ${interval.toUpperCase()} K线数据...`
                : `⏳ Loading ${interval.toUpperCase()} candles...`}
            </span>
          </div>
        )}

        {layers.plan && activePlan && effPlanSide && (() => {
          const tfProf = data?.analysis.timeframe_profile;
          const tfTag = tfProf?.interval_zh || interval.toUpperCase();
          const entryMid = (activePlan.entry_low + activePlan.entry_high) / 2;
          const stopDist = Math.abs(entryMid - activePlan.stop_loss);
          const safeRisk = Number.isFinite(maxRiskUsd) && maxRiskUsd > 0 ? maxRiskUsd : 100;
          const qty = stopDist > 0 ? safeRisk / stopDist : 0;
          const notional = qty * entryMid;
          const rr1 = activePlan.risk_gate?.rr_t1 ?? (stopDist > 0 ? Math.abs(activePlan.t1 - entryMid) / stopDist : 0);
          const estProfit = safeRisk * rr1;
          const fmtQty = (q: number) => (q >= 100 ? q.toFixed(1) : q >= 1 ? q.toFixed(3) : q.toFixed(4));
          const fmtSignedPct = (pct: number | undefined, fallbackTarget: number) => {
            const p = pct !== undefined ? pct : (entryMid > 0 ? ((fallbackTarget - entryMid) / entryMid) * 100 : 0);
            return `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`;
          };
          return (
          <div className={`plan-overlay ${planCollapsed ? 'collapsed' : ''} ${isPreviewPlan ? 'preview' : ''}`}>
            <div
              className="plan-overlay-head"
              onClick={() => setPlanCollapsed((v) => !v)}
            >
              <span>
                {isCounterTrendPlan
                  ? lang === 'zh'
                    ? '⚠️ 逆势观察 · '
                    : '⚠️ Counter · '
                  : isPreviewPlan
                  ? lang === 'zh'
                    ? '预案 · '
                    : 'Prev · '
                  : ''}
                {lang === 'zh'
                  ? effPlanSide === 'bull'
                    ? `${tfTag} · 多头计划`
                    : `${tfTag} · 空头计划`
                  : effPlanSide === 'bull'
                  ? `${interval.toUpperCase()} Bull Plan`
                  : `${interval.toUpperCase()} Bear Plan`}
                {!isCounterTrendPlan && isPreviewPlan ? (lang === 'zh' ? '（未触发）' : ' (Wait)') : ''}
                {planCollapsed ? ` · ${fmtPrice(activePlan.entry_low)}` : ''}
              </span>
              <button
                type="button"
                className="plan-collapse-btn"
                aria-label="Toggle Plan Overlay"
              >
                {planCollapsed ? '▾' : '▴'}
              </button>
            </div>
            {!planCollapsed && (
              <>
                {tfProf && (
                  <div className="plan-tf-strip">
                    <span>
                      <b>{lang === 'zh' ? tfProf.style_zh : tfProf.style_en}</b> · {lang === 'zh' ? `持仓 ${tfProf.holding_zh}` : tfProf.holding_en}
                    </span>
                    <span className="plan-tf-sub">
                      {lang === 'zh'
                        ? `大势看 ${tfProf.htf_zh}${tfProf.ltf ? ` · 入场切 ${tfProf.ltf_zh}` : ''}`
                        : `HTF ${tfProf.htf ? tfProf.htf.toUpperCase() : 'Self'}${tfProf.ltf ? ` · LTF ${tfProf.ltf.toUpperCase()}` : ''}`}
                    </span>
                  </div>
                )}
                <div className="plan-tabs">
                  <button
                    className={`plan-tab ${effPlanSide === 'bull' ? 'active bull' : ''}`}
                    onClick={() => onChangePlanSide('bull')}
                  >
                    {lang === 'zh' ? '多头 / Call' : 'Bull / Call'}
                    {isBullForbidden ? (lang === 'zh' ? ' · 逆势' : ' · Ctr') : ''}
                  </button>
                  <button
                    className={`plan-tab ${effPlanSide === 'bear' ? 'active bear' : ''}`}
                    onClick={() => onChangePlanSide('bear')}
                  >
                    {lang === 'zh' ? '空头 / Put' : 'Bear / Put'}
                    {isBearForbidden ? (lang === 'zh' ? ' · 逆势' : ' · Ctr') : ''}
                  </button>
                </div>
                <div className="plan-card">
                  {isCounterTrendPlan && (
                    <div
                      style={{
                        background: 'rgba(220, 38, 38, 0.09)',
                        border: '1px solid rgba(220, 38, 38, 0.32)',
                        color: '#B91C1C',
                        borderRadius: '6px',
                        padding: '5px 7px',
                        fontSize: '11px',
                        fontWeight: 600,
                        lineHeight: 1.35,
                        marginBottom: '6px',
                      }}
                    >
                      {lang === 'zh'
                        ? `⚠️ 逆大周期观察（当前权限：${permLabelZh}）· 仅作点位参考，不改右侧统一结论`
                        : `⚠️ Counter-trend view (${decision?.permission}) · Reference only; right decision card unchanged`}
                    </div>
                  )}
                  <div className={`plan-status ${isPreviewPlan ? 'preview' : effPlanSide}`}>
                    {isCounterTrendPlan
                      ? lang === 'zh'
                        ? `逆势观察 · 仅看点位参考`
                        : 'Counter-trend · Reference Only'
                      : isPreviewPlan
                      ? lang === 'zh'
                        ? `预案·未触发（等待条件满足）`
                        : 'Preview · Awaiting Trigger'
                      : effPlanSide === 'bull'
                      ? lang === 'zh'
                        ? `做多计划 · ${activePlan.status}`
                        : `Long Plan · ${activePlan.status === '已触发' ? 'Triggered' : 'Pending'}`
                      : lang === 'zh'
                      ? `做空计划 · ${activePlan.status}`
                      : `Short Plan · ${activePlan.status === '已触发' ? 'Triggered' : 'Pending'}`}
                  </div>

                  {activePlan.risk_gate && (() => {
                    const gate = activePlan.risk_gate;
                    const vCls = gate.verdict.toLowerCase();
                    const icon = gate.verdict === 'GO' ? '✅' : gate.verdict === 'GO_SMALLER' ? '⚠️' : '⛔';
                    const sizePct = Math.round(gate.size_factor * 100);
                    return (
                      <div className={`rg-strip ${vCls}`}>
                        <div className="rg-strip-top">
                          <span className="rg-lights" aria-hidden="true">
                            <i className={`rg-dot red ${gate.verdict === 'NO_GO' ? 'on' : ''}`} />
                            <i className={`rg-dot amber ${gate.verdict === 'GO_SMALLER' ? 'on' : ''}`} />
                            <i className={`rg-dot green ${gate.verdict === 'GO' ? 'on' : ''}`} />
                          </span>
                          <b className="rg-strip-lbl">
                            {icon} {lang === 'zh' ? gate.label_zh : gate.label_en}
                          </b>
                          <span className="rg-size-pill">{sizePct}%</span>
                        </div>
                        <div className="rg-strip-sub">
                          <span>{lang === 'zh' ? gate.summary_zh : gate.summary_en}</span>
                          <span className="rg-strip-meta">RR {gate.rr_t1}:1 · {gate.stop_atr} ATR</span>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="plan-box target">
                    <span className="plan-lbl">
                      {lang === 'zh'
                        ? effPlanSide === 'bull'
                          ? '多单止盈 T2'
                          : '空单止盈 T2'
                        : 'Target 2 (T2)'}
                    </span>
                    <span className="plan-val">
                      {fmtPrice(activePlan.t2)} <em className="plan-pct">({fmtSignedPct(activePlan.t2_pct, activePlan.t2)})</em>
                    </span>
                  </div>
                  <div className="plan-box target">
                    <span className="plan-lbl">
                      {lang === 'zh'
                        ? effPlanSide === 'bull'
                          ? '多单止盈 T1'
                          : '空单止盈 T1'
                        : 'Target 1 (T1)'}
                    </span>
                    <span className="plan-val">
                      {fmtPrice(activePlan.t1)} <em className="plan-pct">({fmtSignedPct(activePlan.t1_pct, activePlan.t1)})</em>
                    </span>
                  </div>
                  <div className="plan-box entry">
                    <span className="plan-lbl">
                      {lang === 'zh'
                        ? effPlanSide === 'bull'
                          ? '做多买入区'
                          : '开空入场区'
                        : 'Entry Zone'}
                    </span>
                    <span className="plan-val">
                      {fmtPrice(activePlan.entry_low)} - {fmtPrice(activePlan.entry_high)}
                    </span>
                  </div>
                  <div className="plan-box stop">
                    <span className="plan-lbl">
                      {lang === 'zh'
                        ? effPlanSide === 'bull'
                          ? '多单止损'
                          : '空单止损'
                        : 'Stop Loss'}
                    </span>
                    <span className="plan-val">
                      {fmtPrice(activePlan.stop_loss)} <em className="plan-pct">({fmtSignedPct(activePlan.stop_pct, activePlan.stop_loss)})</em>
                    </span>
                  </div>
                  <div className="plan-sizer">
                    <div className="plan-sizer-top">
                      <span>{lang === 'zh' ? '以损定仓 · 最多亏$' : 'Max Risk $'}</span>
                      <input
                        type="number"
                        min={1}
                        step={10}
                        className="plan-risk-input"
                        value={maxRiskUsd}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setMaxRiskUsd(Number.isFinite(v) && v > 0 ? v : 100);
                        }}
                      />
                    </div>
                    <div className="plan-sizer-metrics">
                      <span>{lang === 'zh' ? '开仓量' : 'Qty'} <b>{fmtQty(qty)}</b></span>
                      <span>{lang === 'zh' ? '名义' : 'Val'} <b>${Math.round(notional).toLocaleString('en-US')}</b></span>
                      <span className="bull">{lang === 'zh' ? 'T1盈' : 'T1'} <b>+${Math.round(estProfit)}</b></span>
                    </div>
                  </div>
                  {onExportPine && (
                    <button
                      type="button"
                      className="pine-export-btn"
                      onClick={() => onExportPine(effPlanSide)}
                    >
                      📐 {lang === 'zh' ? '导出 TV Pine 脚本' : 'Export TV Pine'}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
          );
        })()}
      </div>

      {/* 盘中实时震荡/趋势状态带（位于 MACD 正上方） */}
      {layers.regime && data?.analysis.regime && (
        <div className={`regime-banner ${data.analysis.regime.state}`}>
          <span className="rb-title">
            {lang === 'zh' ? data.analysis.regime.title_zh : data.analysis.regime.title_en}
          </span>
          <span className="rb-desc">
            {lang === 'zh' ? data.analysis.regime.desc_zh : data.analysis.regime.desc_en}
          </span>
        </div>
      )}

      {/* Sub-chart: OI (持仓量变化% · 挤空四象限) / MACD Toggle */}
      <div className="macd-wrap" style={{ display: layers.macd ? undefined : 'none' }}>
        <div className="macd-label subchart-head">
          {data?.meta.market === 'crypto' && derivData?.oi?.series?.length ? (
            <div className="subchart-tabs">
              <button
                type="button"
                className={subChartMode === 'oi' ? 'active' : ''}
                onClick={() => {
                  userToggledSubRef.current = true;
                  setSubChartMode('oi');
                }}
              >
                OI {lang === 'zh' ? '持仓变化%' : 'Δ%'}
              </button>
              <button
                type="button"
                className={subChartMode === 'macd' ? 'active' : ''}
                onClick={() => {
                  userToggledSubRef.current = true;
                  setSubChartMode('macd');
                }}
              >
                MACD
              </button>
            </div>
          ) : (
            <span>MACD 12 / 26 / 9</span>
          )}
          {subChartMode === 'oi' && derivData?.oi?.series?.length && (
            <span className="oi-sub-legend">
              <i className="dot-sq" />{lang === 'zh' ? '挤空' : 'Squeeze'}
              <i className="dot-nl" />{lang === 'zh' ? '新多' : 'NewL'}
              <i className="dot-ns" />{lang === 'zh' ? '新空' : 'NewS'}
              <i className="dot-ll" />{lang === 'zh' ? '多平' : 'LiqL'}
              {derivData.funding && (
                <b className={derivData.funding.current_rate_pct >= 0 ? 'bull' : 'bear'}>
                  {lang === 'zh' ? '费率 ' : 'F '}
                  {derivData.funding.current_rate_pct >= 0 ? '+' : ''}
                  {derivData.funding.current_rate_pct.toFixed(4)}%
                </b>
              )}
            </span>
          )}
          {onToggleLayer && (
            <button
              type="button"
              className="macd-close-x"
              onClick={() => onToggleLayer('macd')}
              title={lang === 'zh' ? '隐藏副图' : 'Hide Sub-chart'}
            >
              ×
            </button>
          )}
        </div>
        <div ref={macdContainerRef} className="macd-canvas" />
      </div>
    </div>
  );
};

export const ChartPanel = memo(ChartPanelInner);
