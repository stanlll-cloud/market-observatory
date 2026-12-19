"""
structure_engine.py — 纯 Python 缠论与多因子结构分析引擎
支持无未来函数的任意 K 线切片（用于历史回放）。
"""

from typing import List, Dict, Any, Tuple
import math


TIMEFRAME_PROFILES: Dict[str, Dict[str, Any]] = {
    "1m": {
        "interval": "1m",
        "interval_zh": "1分",
        "style_zh": "超短剥头皮",
        "style_en": "Scalp",
        "holding_zh": "数分钟~1小时",
        "holding_en": "Mins ~ 1h",
        "htf": "15m",
        "htf_zh": "15分",
        "ltf": None,
        "ltf_zh": "当前",
        "guide_zh": "做1分超短(持仓数分钟~1小时)：看15分定短向，1分定紧凑止损止盈，快进快出",
        "guide_en": "Scalp (mins-1h): align with 15m trend, tight 1m ATR stops & quick exits",
        "dte_crypto_zh": "当日/次日（高风险）",
        "dte_crypto_en": "0-1 DTE (High Risk)",
        "dte_us_zh": "当日/周内（高风险）",
        "dte_us_en": "0-3 DTE (High Risk)",
        "sl_min_atr": 0.8,
        "sl_max_atr": 1.4,
        "rr1": 1.6,
        "rr2": 2.8,
        "entry_atr": 0.25,
        "lookback": 30,
        "max_stop_pct": 0.025,
        "max_t2_pct": 0.08,
    },
    "5m": {
        "interval": "5m",
        "interval_zh": "5分",
        "style_zh": "日内超短",
        "style_en": "Intraday Scalp",
        "holding_zh": "1~4小时",
        "holding_en": "1-4 Hours",
        "htf": "30m",
        "htf_zh": "30分",
        "ltf": "1m",
        "ltf_zh": "1分",
        "guide_zh": "做5分日内(持仓1~4小时)：看30分定日内方向，5分定止盈止损，可切1分卡入场",
        "guide_en": "Intraday (1-4h): align with 30m bias, manage 5m targets, refine entry on 1m",
        "dte_crypto_zh": "1~3 天到期",
        "dte_crypto_en": "1-3 DTE",
        "dte_us_zh": "3~7 天到期",
        "dte_us_en": "3-7 DTE",
        "sl_min_atr": 0.9,
        "sl_max_atr": 1.5,
        "rr1": 1.6,
        "rr2": 2.8,
        "entry_atr": 0.25,
        "lookback": 36,
        "max_stop_pct": 0.035,
        "max_t2_pct": 0.10,
    },
    "15m": {
        "interval": "15m",
        "interval_zh": "15分",
        "style_zh": "日内短线",
        "style_en": "Intraday Swing",
        "holding_zh": "数小时~1天",
        "holding_en": "Hours ~ 1d",
        "htf": "1h",
        "htf_zh": "1小时",
        "ltf": "5m",
        "ltf_zh": "5分",
        "guide_zh": "做15分短线(持仓数小时~1天)：看1小时定方向，15分定止盈止损，切5分找精细入场",
        "guide_en": "Short-term (hours-1d): check 1H bias, use 15m levels, enter on 5m",
        "dte_crypto_zh": "2~5 天到期",
        "dte_crypto_en": "2-5 DTE",
        "dte_us_zh": "7~14 天到期",
        "dte_us_en": "7-14 DTE",
        "sl_min_atr": 0.9,
        "sl_max_atr": 1.6,
        "rr1": 1.7,
        "rr2": 3.0,
        "entry_atr": 0.25,
        "lookback": 40,
        "max_stop_pct": 0.05,
        "max_t2_pct": 0.14,
    },
    "30m": {
        "interval": "30m",
        "interval_zh": "30分",
        "style_zh": "短线日内/隔夜",
        "style_en": "Overnight Swing",
        "holding_zh": "0.5~2天",
        "holding_en": "0.5-2 Days",
        "htf": "4h",
        "htf_zh": "4小时",
        "ltf": "5m",
        "ltf_zh": "5分",
        "guide_zh": "做30分交易(持仓0.5~2天)：看4小时定大方向，30分定止盈止损，切5分找入场",
        "guide_en": "Overnight (0.5-2d): check 4H trend, manage 30m levels, enter on 5m",
        "dte_crypto_zh": "3~7 天到期",
        "dte_crypto_en": "3-7 DTE",
        "dte_us_zh": "7~14 天到期",
        "dte_us_en": "7-14 DTE",
        "sl_min_atr": 1.0,
        "sl_max_atr": 1.6,
        "rr1": 1.7,
        "rr2": 3.0,
        "entry_atr": 0.25,
        "lookback": 40,
        "max_stop_pct": 0.06,
        "max_t2_pct": 0.16,
    },
    "1h": {
        "interval": "1h",
        "interval_zh": "1小时",
        "style_zh": "短线波段",
        "style_en": "Short Swing",
        "holding_zh": "1~3天",
        "holding_en": "1-3 Days",
        "htf": "4h",
        "htf_zh": "4小时",
        "ltf": "15m",
        "ltf_zh": "15分",
        "guide_zh": "做短线波段(持仓1~3天)：看4小时定方向，1小时定止盈止损，切15分找精准入场",
        "guide_en": "Short Swing (1-3d): check 4H bias, use 1H levels, enter on 15m",
        "dte_crypto_zh": "5~10 天到期",
        "dte_crypto_en": "5-10 DTE",
        "dte_us_zh": "14~21 天到期",
        "dte_us_en": "14-21 DTE",
        "sl_min_atr": 1.0,
        "sl_max_atr": 1.7,
        "rr1": 1.8,
        "rr2": 3.0,
        "entry_atr": 0.30,
        "lookback": 48,
        "max_stop_pct": 0.08,
        "max_t2_pct": 0.22,
    },
    "4h": {
        "interval": "4h",
        "interval_zh": "4小时",
        "style_zh": "中短波段",
        "style_en": "Medium Swing",
        "holding_zh": "3~10天",
        "holding_en": "3-10 Days",
        "htf": "1d",
        "htf_zh": "日线",
        "ltf": "1h",
        "ltf_zh": "1小时",
        "guide_zh": "做中短波段(持仓3~10天)：看日线定大势，4小时定止盈止损，切1小时找回踩/反抽入场",
        "guide_en": "Medium Swing (3-10d): check 1D trend, manage 4H levels, enter on 1H",
        "dte_crypto_zh": "7~14 天到期",
        "dte_crypto_en": "7-14 DTE",
        "dte_us_zh": "21~35 天到期",
        "dte_us_en": "21-35 DTE",
        "sl_min_atr": 1.0,
        "sl_max_atr": 1.7,
        "rr1": 1.7,
        "rr2": 2.8,
        "entry_atr": 0.30,
        "lookback": 50,
        "max_stop_pct": 0.12,
        "max_t2_pct": 0.30,
    },
    "1d": {
        "interval": "1d",
        "interval_zh": "日线",
        "style_zh": "日线趋势",
        "style_en": "Daily Trend",
        "holding_zh": "1~4周",
        "holding_en": "1-4 Weeks",
        "htf": "1w",
        "htf_zh": "周线",
        "ltf": "1h/4h",
        "ltf_zh": "1H/4H",
        "guide_zh": "做日线交易(持仓1~4周)：看周线定牛熊大势，日线定方向与止盈止损，切 1H/4H 找精细入场",
        "guide_en": "Daily Trend (1-4w): align with 1W macro, use 1D levels, enter on 1H/4H",
        "dte_crypto_zh": "14~30 天到期",
        "dte_crypto_en": "14-30 DTE",
        "dte_us_zh": "30~60 天到期",
        "dte_us_en": "30-60 DTE",
        "sl_min_atr": 0.9,
        "sl_max_atr": 1.5,
        "rr1": 1.6,
        "rr2": 2.6,
        "entry_atr": 0.30,
        "lookback": 60,
        "max_stop_pct": 0.18,
        "max_t2_pct": 0.45,
    },
    "1w": {
        "interval": "1w",
        "interval_zh": "周线",
        "style_zh": "周线长线",
        "style_en": "Weekly Macro",
        "holding_zh": "1~6个月",
        "holding_en": "1-6 Months",
        "htf": None,
        "htf_zh": "独立大势",
        "ltf": "1d",
        "ltf_zh": "日线",
        "guide_zh": "做周线长线(持仓1~6个月)：周线独立定大势与大空间目标，切日线找分批入场",
        "guide_en": "Weekly Position (1-6m): independent macro levels on 1W, scale entries on 1D",
        "dte_crypto_zh": "30~90 天到期",
        "dte_crypto_en": "30-90 DTE",
        "dte_us_zh": "60~180 天到期",
        "dte_us_en": "60-180 DTE",
        "sl_min_atr": 0.8,
        "sl_max_atr": 1.3,
        "rr1": 1.5,
        "rr2": 2.4,
        "entry_atr": 0.30,
        "lookback": 60,
        "max_stop_pct": 0.28,
        "max_t2_pct": 0.60,
    },
}


def get_timeframe_profile(interval: str) -> Dict[str, Any]:
    key = (interval or "1h").lower().strip()
    return dict(TIMEFRAME_PROFILES.get(key, TIMEFRAME_PROFILES["1h"]))


def _ema(values: List[float], period: int) -> List[float]:
    if not values:
        return []
    k = 2.0 / (period + 1)
    result = [values[0]]
    for v in values[1:]:
        result.append(v * k + result[-1] * (1.0 - k))
    return result


def _sma(values: List[float], period: int) -> List[float]:
    if not values:
        return []
    out: List[float] = []
    acc = 0.0
    for i, v in enumerate(values):
        acc += v
        if i >= period:
            acc -= values[i - period]
        denom = period if i >= period - 1 else (i + 1)
        out.append(acc / denom)
    return out


def compute_vwap(candles: List[Dict[str, Any]], interval: str = "1h") -> Dict[str, Any]:
    """计算日内锚定 VWAP（1m~1h 按自然日重置）或 20 根滚动 VWAP（4h~1w）。"""
    if not candles:
        return {"line": [], "current": 0.0, "dist_pct": 0.0, "above": True}

    intraday = interval in ("1m", "5m", "15m", "30m", "1h")
    line: List[Dict[str, Any]] = []

    if intraday:
        cur_day = -1
        cum_pv = 0.0
        cum_v = 0.0
        for c in candles:
            day = int(c["time"]) // 86400
            if day != cur_day:
                cur_day = day
                cum_pv = 0.0
                cum_v = 0.0
            tp = (c["high"] + c["low"] + c["close"]) / 3.0
            vol = c.get("volume", 0.0) or 0.0
            if vol > 0:
                cum_pv += tp * vol
                cum_v += vol
                vwap_val = cum_pv / cum_v
            else:
                vwap_val = c["close"] if cum_v == 0 else (cum_pv / cum_v)
            line.append({"time": c["time"], "value": round(vwap_val, 4)})
    else:
        window = 20
        for i in range(len(candles)):
            sub = candles[max(0, i - window + 1) : i + 1]
            pv = 0.0
            vv = 0.0
            for c in sub:
                tp = (c["high"] + c["low"] + c["close"]) / 3.0
                vol = c.get("volume", 0.0) or 0.0
                pv += tp * vol
                vv += vol
            vwap_val = (pv / vv) if vv > 0 else candles[i]["close"]
            line.append({"time": candles[i]["time"], "value": round(vwap_val, 4)})

    last_vwap = line[-1]["value"] if line else candles[-1]["close"]
    last_close = candles[-1]["close"]
    dist_pct = ((last_close - last_vwap) / last_vwap * 100.0) if last_vwap else 0.0
    return {
        "line": line,
        "current": round(last_vwap, 4),
        "dist_pct": round(dist_pct, 2),
        "above": last_close >= last_vwap,
    }


def compute_dual_ma(
    candles: List[Dict[str, Any]],
    ma_type: str = "ema",
    fast_period: int = 20,
    slow_period: int = 60,
) -> Dict[str, Any]:
    if not candles:
        return {
            "ma_type": ma_type,
            "fast_period": fast_period,
            "slow_period": slow_period,
            "fast_line": [],
            "slow_line": [],
            "crosses": [],
            "fast_val": 0.0,
            "slow_val": 0.0,
            "spread_pct": 0.0,
            "atr_pct": 0.0,
            "trend": "neutral",
            "trend_label_zh": "数据不足",
            "trend_label_en": "Insufficient Data",
        }

    closes = [c["close"] for c in candles]
    fn = _sma if ma_type.lower() == "sma" else _ema
    fast_vals = fn(closes, max(2, fast_period))
    slow_vals = fn(closes, max(3, slow_period))

    fast_line = [{"time": c["time"], "value": round(v, 4)} for c, v in zip(candles, fast_vals)]
    slow_line = [{"time": c["time"], "value": round(v, 4)} for c, v in zip(candles, slow_vals)]

    crosses: List[Dict[str, Any]] = []
    for i in range(1, len(candles)):
        prev_diff = fast_vals[i - 1] - slow_vals[i - 1]
        curr_diff = fast_vals[i] - slow_vals[i]
        if prev_diff <= 0 < curr_diff:
            crosses.append({
                "time": candles[i]["time"],
                "price": round(candles[i]["low"], 4),
                "type": "golden",
                "label": f"金叉 {fast_period}/{slow_period}",
            })
        elif prev_diff >= 0 > curr_diff:
            crosses.append({
                "time": candles[i]["time"],
                "price": round(candles[i]["high"], 4),
                "type": "death",
                "label": f"死叉 {fast_period}/{slow_period}",
            })

    last_price = closes[-1]
    f_last = fast_vals[-1]
    s_last = slow_vals[-1]
    spread_pct = ((f_last - s_last) / s_last * 100.0) if s_last else 0.0
    dist_fast_pct = ((last_price - f_last) / f_last * 100.0) if f_last else 0.0

    atr_vals = _compute_atr14(candles, 14)
    atr_last = float(atr_vals[-1]) if atr_vals else 0.0
    atr_pct = (atr_last / last_price * 100.0) if (last_price and atr_last > 0) else 1.5

    tangled_thr = max(0.20, min(2.5, atr_pct * 0.22))
    pullback_thr = max(0.6, min(5.0, atr_pct * 0.65))
    overext_thr = max(1.8, min(14.0, atr_pct * 1.6))

    if abs(spread_pct) < tangled_thr:
        trend = "tangled"
        label_zh = "麻绳缠绕 · 铁律空仓"
        label_en = "Tangled Chop · Stay Flat"
    elif f_last > s_last and -pullback_thr <= dist_fast_pct <= pullback_thr:
        trend = "pullback_buy"
        label_zh = "多头发散 · 回踩买点"
        label_en = "Bullish Pullback Buy"
    elif f_last > s_last and dist_fast_pct > overext_thr:
        trend = "overextended"
        label_zh = "多头加速 · 勿追高"
        label_en = "Extended · Wait Pullback"
    elif f_last > s_last and last_price >= s_last:
        trend = "bullish"
        label_zh = "多头排列 · 均线上行"
        label_en = "Bullish Alignment"
    elif f_last > s_last:
        trend = "pullback"
        label_zh = "多头回踩 · 关注慢线"
        label_en = "Testing Slow MA"
    elif f_last < s_last and -pullback_thr <= dist_fast_pct <= pullback_thr:
        trend = "rebound_short"
        label_zh = "空头反抽 · 快线空点"
        label_en = "Bearish Pullback Short"
    elif f_last < s_last and dist_fast_pct < -overext_thr:
        trend = "oversold"
        label_zh = "空头超跌 · 勿追空"
        label_en = "Oversold · No Short Chase"
    elif f_last < s_last and dist_fast_pct > pullback_thr:
        trend = "rebound"
        label_zh = "空头反抽 · 越过快线"
        label_en = "Bearish Rebound"
    else:
        trend = "bearish"
        label_zh = "空头排列 · 顺势偏空"
        label_en = "Bearish Alignment"

    return {
        "ma_type": ma_type.lower(),
        "fast_period": fast_period,
        "slow_period": slow_period,
        "fast_line": fast_line,
        "slow_line": slow_line,
        "crosses": crosses[-10:],
        "fast_val": round(f_last, 4),
        "slow_val": round(s_last, 4),
        "spread_pct": round(spread_pct, 2),
        "dist_fast_pct": round(dist_fast_pct, 2),
        "atr_pct": round(atr_pct, 2),
        "trend": trend,
        "trend_label_zh": label_zh,
        "trend_label_en": label_en,
    }


def compute_bull_band(
    candles: List[Dict[str, Any]],
    period: int = 20,
) -> Dict[str, Any]:
    """计算牛市支撑带 (EMA20 + MA20/SMA20 两条同周期均线及拐头方向)."""
    if len(candles) < 5:
        return {
            "period": period,
            "ema_line": [],
            "sma_line": [],
            "ema_val": 0.0,
            "sma_val": 0.0,
            "ema_rising": False,
            "sma_rising": False,
            "both_rising": False,
            "both_falling": False,
            "price_above": False,
            "price_below": False,
            "ema_above_sma": False,
            "state": "neutral",
            "label_zh": "数据不足",
            "label_en": "Insufficient Data",
        }

    closes = [float(c["close"]) for c in candles]
    p = max(2, period)
    ema_vals = _ema(closes, p)
    sma_vals = _sma(closes, p)

    skip = min(p - 1, max(0, len(candles) - 1))
    ema_line = [
        {"time": candles[i]["time"], "value": round(ema_vals[i], 4)}
        for i in range(skip, len(candles))
    ]
    sma_line = [
        {"time": candles[i]["time"], "value": round(sma_vals[i], 4)}
        for i in range(skip, len(candles))
    ]

    lookback = min(3, len(candles) - 1)
    ema_last = ema_vals[-1]
    sma_last = sma_vals[-1]
    ema_rising = ema_last > ema_vals[-1 - lookback]
    sma_rising = sma_last > sma_vals[-1 - lookback]
    both_rising = ema_rising and sma_rising
    both_falling = (ema_last < ema_vals[-1 - lookback]) and (sma_last < sma_vals[-1 - lookback])

    last_close = closes[-1]
    band_hi = max(ema_last, sma_last)
    band_lo = min(ema_last, sma_last)
    price_above = last_close > band_hi
    price_below = last_close < band_lo
    ema_above_sma = ema_last >= sma_last

    if price_above and both_rising and ema_above_sma:
        state = "bull_rising"
        label_zh = "双20上方齐拐向上 · 牛市主升"
        label_en = "Above 20 Band · Rising Bull"
    elif price_above and both_rising:
        state = "bull_rising"
        label_zh = "站上双20带 · 拐头向上"
        label_en = "Above 20 Band · Curling Up"
    elif price_above:
        state = "bull_watch"
        label_zh = "价格在双20上方 · 观察拐头"
        label_en = "Above 20 Band · Watch Slope"
    elif not price_below:
        state = "inside_band"
        label_zh = "回踩测试双20支撑带"
        label_en = "Testing 20 Support Band"
    elif both_falling:
        state = "bear_falling"
        label_zh = "跌破双20且向下压制 · 弱势"
        label_en = "Below 20 Band · Bearish"
    else:
        state = "bear_below"
        label_zh = "位于双20带下方 · 观望"
        label_en = "Below 20 Band"

    return {
        "period": p,
        "ema_line": ema_line,
        "sma_line": sma_line,
        "ema_val": round(ema_last, 4),
        "sma_val": round(sma_last, 4),
        "ema_rising": ema_rising,
        "sma_rising": sma_rising,
        "both_rising": both_rising,
        "both_falling": both_falling,
        "price_above": price_above,
        "price_below": price_below,
        "ema_above_sma": ema_above_sma,
        "state": state,
        "label_zh": label_zh,
        "label_en": label_en,
    }


_FIB_LOOKBACK_BY_IV: Dict[str, int] = {
    "1m": 120,
    "5m": 120,
    "15m": 96,
    "30m": 96,
    "1h": 120,
    "4h": 150,
    "1d": 180,
    "1w": 200,
}


def compute_fibonacci_confluence(
    candles: List[Dict[str, Any]],
    dual_ma: Dict[str, Any],
    lookback: int | None = None,
    interval: str = "1h",
) -> Dict[str, Any]:
    iv_key = (interval or "1h").lower().strip()
    eff_lookback = lookback if lookback is not None else _FIB_LOOKBACK_BY_IV.get(iv_key, 120)
    use_log_pref = iv_key in ("1d", "1w")
    window = candles[-eff_lookback:] if len(candles) > eff_lookback else candles
    if len(window) < 10:
        return {
            "direction": "up",
            "scale": "log" if use_log_pref else "linear",
            "swing_high": 0.0,
            "swing_low": 0.0,
            "levels": [],
            "extensions": [],
            "confluence": False,
            "match_label_zh": "样本不足",
            "match_label_en": "Insufficient data",
        }

    high_idx = max(range(len(window)), key=lambda i: window[i]["high"])
    low_idx = min(range(len(window)), key=lambda i: window[i]["low"])
    swing_high = window[high_idx]["high"]
    swing_low = window[low_idx]["low"]
    span = swing_high - swing_low
    if span <= 0:
        return {
            "direction": "up",
            "scale": "log" if use_log_pref else "linear",
            "swing_high": round(swing_high, 4),
            "swing_low": round(swing_low, 4),
            "levels": [],
            "extensions": [],
            "confluence": False,
            "match_label_zh": "无明显波段",
            "match_label_en": "No clear swing",
        }

    last_close = float(window[-1]["close"])
    use_log = use_log_pref and swing_low > 0 and swing_high > swing_low
    ext_ratios = (("1.272", 1.272), ("1.618", 1.618), ("2.618", 2.618))
    if not use_log:
        ext_ratios = (("1.272", 1.272), ("1.618", 1.618), ("2.618", 2.618))

    # 若低点在先、高点在后，说明主波段向上，回撤从高点往下算；反之从低点往上算反抽
    if low_idx < high_idx:
        direction = "up"
        levels = [
            {"ratio": "0.382", "price": round(swing_high - span * 0.382, 4), "kind": "retrace"},
            {"ratio": "0.5", "price": round(swing_high - span * 0.5, 4), "kind": "retrace"},
            {"ratio": "0.618", "price": round(swing_high - span * 0.618, 4), "kind": "retrace"},
        ]
        if use_log:
            ratio_base = swing_high / swing_low
            ext_levels = [
                {"ratio": r_lbl, "price": round(swing_low * (ratio_base ** r_val), 4), "kind": "extension"}
                for r_lbl, r_val in ext_ratios
                if swing_low * (ratio_base ** r_val) > 0
            ]
        else:
            ext_levels = [
                {"ratio": r_lbl, "price": round(swing_low + span * r_val, 4), "kind": "extension"}
                for r_lbl, r_val in ext_ratios
                if swing_low + span * r_val > 0
            ]
    else:
        direction = "down"
        levels = [
            {"ratio": "0.382", "price": round(swing_low + span * 0.382, 4), "kind": "retrace"},
            {"ratio": "0.5", "price": round(swing_low + span * 0.5, 4), "kind": "retrace"},
            {"ratio": "0.618", "price": round(swing_low + span * 0.618, 4), "kind": "retrace"},
        ]
        if use_log:
            ratio_base = swing_high / swing_low
            ext_levels = [
                {"ratio": r_lbl, "price": round(swing_high / (ratio_base ** r_val), 4), "kind": "extension"}
                for r_lbl, r_val in ext_ratios
                if (swing_high / (ratio_base ** r_val)) >= last_close * 0.20 and (swing_high / (ratio_base ** r_val)) > 0
            ]
        else:
            ext_levels = [
                {"ratio": r_lbl, "price": round(swing_high - span * r_val, 4), "kind": "extension"}
                for r_lbl, r_val in ext_ratios
                if (swing_high - span * r_val) >= last_close * 0.25 and (swing_high - span * r_val) > 0
            ]

    fast_v = dual_ma.get("fast_val", 0.0)
    slow_v = dual_ma.get("slow_val", 0.0)
    matches = []
    for lv in levels:
        lp = lv["price"]
        if lp <= 0:
            continue
        if fast_v and abs(fast_v - lp) / lp <= 0.012:
            matches.append((lv["ratio"], "黄线", "Fast MA"))
        elif slow_v and abs(slow_v - lp) / lp <= 0.012:
            matches.append((lv["ratio"], "蓝线", "Slow MA"))

    if matches:
        ratio, ma_zh, ma_en = matches[0]
        return {
            "direction": direction,
            "scale": "log" if use_log else "linear",
            "swing_high": round(swing_high, 4),
            "swing_low": round(swing_low, 4),
            "levels": levels,
            "extensions": ext_levels,
            "confluence": True,
            "match_label_zh": f"★ 黄金共振：{ratio} 与{ma_zh}重合",
            "match_label_en": f"★ Confluence: {ratio} aligns with {ma_en}",
        }

    return {
        "direction": direction,
        "scale": "log" if use_log else "linear",
        "swing_high": round(swing_high, 4),
        "swing_low": round(swing_low, 4),
        "levels": levels,
        "extensions": ext_levels,
        "confluence": False,
        "match_label_zh": "未共振（常规走势，以双均线为准）",
        "match_label_en": "No MA alignment (follow Dual MA)",
    }


def detect_consolidation_regime(
    candles: List[Dict[str, Any]],
    dual_ma: Dict[str, Any],
    market: str = "crypto",
) -> Dict[str, Any]:
    """识别盘中实时状态：压力震荡(下跌中继) / 麻绳缠绕 / 支撑蓄势 / 单边趋势"""
    if len(candles) < 20 or not dual_ma.get("fast_line"):
        return {
            "state": "trend",
            "title_zh": "等待更多 K 线",
            "title_en": "Loading",
            "desc_zh": "数据加载中",
            "desc_en": "Loading",
            "range_pct": 0.0,
            "markers": [],
        }

    fast_line = dual_ma["fast_line"]
    slow_line = dual_ma["slow_line"]
    atr_pct = float(dual_ma.get("atr_pct") or 1.5)
    hist_chop_thr = max(1.0, min(14.0, atr_pct * 1.4))
    cur_chop_thr = max(1.2, min(18.0, atr_pct * 1.65))
    tangled_thr = max(0.20, min(2.5, atr_pct * 0.22))

    # 扫描最近一段历史中连续窄幅横盘区间，给图表打点
    markers: List[Dict[str, Any]] = []
    last_m_idx = -99
    for i in range(12, len(candles)):
        win = candles[i - 6 : i + 1]
        hi = max(c["high"] for c in win)
        lo = min(c["low"] for c in win)
        mid = (hi + lo) / 2.0 or 1.0
        rng_pct = (hi - lo) / mid * 100.0
        f_v = fast_line[i]["value"]
        s_v = slow_line[i]["value"]
        # 6根K线振幅收窄且在均线下方受压
        if rng_pct <= hist_chop_thr and hi <= s_v * 1.005 and f_v < s_v and (i - last_m_idx) >= 10:
            markers.append({
                "time": candles[i]["time"],
                "type": "bear_chop",
                "label": "压力震荡",
            })
            last_m_idx = i

    # 当前最新盘中状态
    recent = candles[-7:]
    r_hi = max(c["high"] for c in recent)
    r_lo = min(c["low"] for c in recent)
    r_mid = (r_hi + r_lo) / 2.0 or 1.0
    cur_range_pct = round((r_hi - r_lo) / r_mid * 100.0, 2)

    ma_trend = dual_ma["trend"]
    spread = abs(dual_ma.get("spread_pct", 0.0))

    if ma_trend == "tangled" or spread < tangled_thr:
        return {
            "state": "tangled",
            "title_zh": "麻绳缠绕震荡",
            "title_en": "Tangled Chop",
            "desc_zh": f"黄蓝均线粘合（剪刀差 {dual_ma['spread_pct']:+.2f}%），近7根振幅 {cur_range_pct}%",
            "desc_en": f"MAs tangled ({dual_ma['spread_pct']:+.2f}%), 7-bar range {cur_range_pct}%",
            "range_pct": cur_range_pct,
            "markers": markers[-1:],
        }

    if ma_trend in ("bearish", "rebound", "rebound_short", "oversold") and cur_range_pct <= cur_chop_thr:
        return {
            "state": "bear_chop",
            "title_zh": "压力震荡（下跌中继形态）",
            "title_en": "Bearish Consolidation",
            "desc_zh": f"价格位于均线下方窄幅横盘（近7根振幅 {cur_range_pct}%）",
            "desc_en": f"Tight chop below MAs (7-bar range {cur_range_pct}%)",
            "range_pct": cur_range_pct,
            "markers": markers[-1:],
        }

    if ma_trend in ("pullback_buy", "bullish", "pullback") and cur_range_pct <= cur_chop_thr:
        return {
            "state": "bull_chop",
            "title_zh": "支撑蓄势震荡",
            "title_en": "Bullish Consolidation",
            "desc_zh": f"均线多头排列且窄幅整理（近7根振幅 {cur_range_pct}%）",
            "desc_en": f"Tight consolidation above MA support (7-bar range {cur_range_pct}%)",
            "range_pct": cur_range_pct,
            "markers": markers[-1:],
        }

    if ma_trend in ("bearish", "rebound", "rebound_short", "oversold"):
        return {
            "state": "bear_trend",
            "title_zh": "空头均线形态",
            "title_en": "Bearish Structure",
            "desc_zh": f"黄线在蓝线下方（剪刀差 {dual_ma['spread_pct']:+.2f}%），近7根振幅 {cur_range_pct}%",
            "desc_en": f"Fast MA below Slow MA ({dual_ma['spread_pct']:+.2f}%), 7-bar range {cur_range_pct}%",
            "range_pct": cur_range_pct,
            "markers": markers[-1:],
        }

    return {
        "state": "bull_trend",
        "title_zh": "多头均线形态",
        "title_en": "Bullish Structure",
        "desc_zh": f"黄线在蓝线上方（剪刀差 {dual_ma['spread_pct']:+.2f}%），近7根振幅 {cur_range_pct}%",
        "desc_en": f"Fast MA above Slow MA ({dual_ma['spread_pct']:+.2f}%), 7-bar range {cur_range_pct}%",
        "range_pct": cur_range_pct,
        "markers": markers[-1:],
    }


def compute_macd(candles: List[Dict[str, Any]], fast: int = 12, slow: int = 26, signal: int = 9) -> List[Dict[str, Any]]:
    if not candles:
        return []
    closes = [c["close"] for c in candles]
    ema_fast = _ema(closes, fast)
    ema_slow = _ema(closes, slow)
    dif = [f - s for f, s in zip(ema_fast, ema_slow)]
    dea = _ema(dif, signal)
    out = []
    for i, c in enumerate(candles):
        hist = (dif[i] - dea[i]) * 2.0
        out.append({
            "time": c["time"],
            "dif": round(dif[i], 4),
            "dea": round(dea[i], 4),
            "hist": round(hist, 4),
        })
    return out


def _merge_containment(candles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """K线包含处理，保留原始索引和时间戳用于定位极值。"""
    if len(candles) < 2:
        return [{"idx": i, **c} for i, c in enumerate(candles)]

    merged: List[Dict[str, Any]] = []
    direction = 1  # 1=up, -1=down
    for i, c in enumerate(candles):
        item = {
            "idx": i,
            "time": c["time"],
            "high": c["high"],
            "low": c["low"],
            "open": c["open"],
            "close": c["close"],
        }
        if not merged:
            merged.append(item)
            continue

        prev = merged[-1]
        is_contained = (
            (prev["high"] >= item["high"] and prev["low"] <= item["low"]) or
            (item["high"] >= prev["high"] and item["low"] <= prev["low"])
        )
        if is_contained:
            if direction >= 0:
                new_high = max(prev["high"], item["high"])
                new_low = max(prev["low"], item["low"])
                use_cur = item["high"] >= prev["high"]
            else:
                new_high = min(prev["high"], item["high"])
                new_low = min(prev["low"], item["low"])
                use_cur = item["low"] <= prev["low"]
            prev["high"] = new_high
            prev["low"] = new_low
            if use_cur:
                prev["idx"] = item["idx"]
                prev["time"] = item["time"]
        else:
            if item["high"] > prev["high"] and item["low"] > prev["low"]:
                direction = 1
            elif item["high"] < prev["high"] and item["low"] < prev["low"]:
                direction = -1
            merged.append(item)
    return merged


def _detect_fractals(merged: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    fractals: List[Dict[str, Any]] = []
    for i in range(1, len(merged) - 1):
        p, c, n = merged[i - 1], merged[i], merged[i + 1]
        if c["high"] > p["high"] and c["high"] > n["high"] and c["low"] > p["low"] and c["low"] > n["low"]:
            fractals.append({
                "merged_idx": i,
                "index": c["idx"],
                "time": c["time"],
                "price": c["high"],
                "type": "top",
            })
        elif c["low"] < p["low"] and c["low"] < n["low"] and c["high"] < p["high"] and c["high"] < n["high"]:
            fractals.append({
                "merged_idx": i,
                "index": c["idx"],
                "time": c["time"],
                "price": c["low"],
                "type": "bottom",
            })
    return fractals


def _build_strokes(fractals: List[Dict[str, Any]], candles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if len(fractals) < 2:
        return []

    selected: List[Dict[str, Any]] = [fractals[0]]
    for f in fractals[1:]:
        last = selected[-1]
        if f["type"] == last["type"]:
            # 同向分型取更极值
            if (f["type"] == "top" and f["price"] > last["price"]) or (
                f["type"] == "bottom" and f["price"] < last["price"]
            ):
                selected[-1] = f
        else:
            # 异向分型需满足至少间隔4根原始K线且价格合理
            if f["index"] - last["index"] >= 4:
                if (last["type"] == "bottom" and f["price"] > last["price"]) or (
                    last["type"] == "top" and f["price"] < last["price"]
                ):
                    selected.append(f)

    strokes: List[Dict[str, Any]] = []
    for i in range(len(selected) - 1):
        a, b = selected[i], selected[i + 1]
        strokes.append({
            "start_idx": a["index"],
            "end_idx": b["index"],
            "start_time": a["time"],
            "end_time": b["time"],
            "start_price": round(a["price"], 4),
            "end_price": round(b["price"], 4),
            "direction": "up" if b["price"] > a["price"] else "down",
        })
    return strokes


def _build_segments(strokes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """简化特征序列线段划分：至少3笔且突破前同向极值时延续，否则转向。"""
    if len(strokes) < 3:
        return []

    segments: List[Dict[str, Any]] = []
    seg_start = strokes[0]
    cur_dir = strokes[0]["direction"]
    cur_extreme = strokes[0]["end_price"]
    cur_end = strokes[0]

    i = 1
    while i < len(strokes):
        s = strokes[i]
        if s["direction"] == cur_dir:
            if (cur_dir == "up" and s["end_price"] >= cur_extreme) or (
                cur_dir == "down" and s["end_price"] <= cur_extreme
            ):
                cur_extreme = s["end_price"]
                cur_end = s
            else:
                # 未创新高/新低，检查下一笔是否反向破坏前段特征
                if i + 1 < len(strokes):
                    nxt = strokes[i + 1]
                    if (cur_dir == "up" and nxt["end_price"] < s["start_price"] * 0.998) or (
                        cur_dir == "down" and nxt["end_price"] > s["start_price"] * 1.002
                    ):
                        segments.append({
                            "start_time": seg_start["start_time"],
                            "end_time": cur_end["end_time"],
                            "start_price": seg_start["start_price"],
                            "end_price": cur_end["end_price"],
                            "direction": cur_dir,
                        })
                        seg_start = s
                        cur_dir = s["direction"]
                        cur_extreme = s["end_price"]
                        cur_end = s
        i += 1

    segments.append({
        "start_time": seg_start["start_time"],
        "end_time": cur_end["end_time"],
        "start_price": seg_start["start_price"],
        "end_price": cur_end["end_price"],
        "direction": cur_dir,
    })
    return segments


def _build_centers(strokes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """连续3笔重叠区间构成中枢 (ZG = min(highs), ZD = max(lows))。"""
    if len(strokes) < 3:
        return []

    centers: List[Dict[str, Any]] = []
    i = 0
    while i <= len(strokes) - 3:
        s1, s2, s3 = strokes[i], strokes[i + 1], strokes[i + 2]
        h1, l1 = max(s1["start_price"], s1["end_price"]), min(s1["start_price"], s1["end_price"])
        h2, l2 = max(s2["start_price"], s2["end_price"]), min(s2["start_price"], s2["end_price"])
        h3, l3 = max(s3["start_price"], s3["end_price"]), min(s3["start_price"], s3["end_price"])

        zg = min(h1, h2, h3)
        zd = max(l1, l2, l3)
        if zg > zd:
            gg = max(h1, h2, h3)
            dd = min(l1, l2, l3)
            end_time = s3["end_time"]
            j = i + 3
            while j < len(strokes):
                sj = strokes[j]
                hj, lj = max(sj["start_price"], sj["end_price"]), min(sj["start_price"], sj["end_price"])
                if lj <= zg and hj >= zd:
                    gg = max(gg, hj)
                    dd = min(dd, lj)
                    end_time = sj["end_time"]
                    j += 1
                else:
                    break
            centers.append({
                "start_time": s1["start_time"],
                "end_time": end_time,
                "zg": round(zg, 4),
                "zd": round(zd, 4),
                "gg": round(gg, 4),
                "dd": round(dd, 4),
                "level": "笔中枢",
            })
            i = j
        else:
            i += 1
    return centers


def _detect_signals(strokes: List[Dict[str, Any]], macd: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """基于相邻同向笔的 MACD 柱面积/峰值对比识别顶底背驰历史信号。"""
    if len(strokes) < 4 or not macd:
        return []

    signals: List[Dict[str, Any]] = []
    for i in range(2, len(strokes)):
        prev_s = strokes[i - 2]
        curr_s = strokes[i]
        if prev_s["direction"] != curr_s["direction"]:
            continue

        prev_hist = [abs(m["hist"]) for m in macd[prev_s["start_idx"]: prev_s["end_idx"] + 1]]
        curr_hist = [abs(m["hist"]) for m in macd[curr_s["start_idx"]: curr_s["end_idx"] + 1]]
        if not prev_hist or not curr_hist:
            continue

        prev_power = sum(prev_hist)
        curr_power = sum(curr_hist)

        if curr_s["direction"] == "up" and curr_s["end_price"] > prev_s["end_price"] and curr_power < prev_power * 0.85:
            signals.append({
                "time": curr_s["end_time"],
                "price": curr_s["end_price"],
                "type": "top_div",
                "label": "顶背力度减弱",
            })
        elif curr_s["direction"] == "down" and curr_s["end_price"] < prev_s["end_price"] and curr_power < prev_power * 0.85:
            signals.append({
                "time": curr_s["end_time"],
                "price": curr_s["end_price"],
                "type": "bottom_div",
                "label": "底背力度衰竭",
            })
    return signals[-12:]


def _compute_similar_samples(candles: List[Dict[str, Any]], window: int = 15, horizon: int = 12) -> Dict[str, Any]:
    if len(candles) < window + horizon + 20:
        return {"count": 0, "up_pct": 33, "flat_pct": 34, "down_pct": 33, "horizon": horizon}

    def _norm_returns(seq: List[Dict[str, Any]]) -> List[float]:
        base = seq[0]["close"] or 1.0
        return [(c["close"] - base) / base for c in seq]

    target = _norm_returns(candles[-window:])
    t_norm = math.sqrt(sum(x * x for x in target)) or 1e-9

    matches: List[float] = []
    limit_idx = len(candles) - window - horizon
    for i in range(0, limit_idx, 2):
        cand = _norm_returns(candles[i: i + window])
        c_norm = math.sqrt(sum(x * x for x in cand)) or 1e-9
        cos_sim = sum(a * b for a, b in zip(target, cand)) / (t_norm * c_norm)
        if cos_sim >= 0.78:
            future_ret = (candles[i + window + horizon - 1]["close"] - candles[i + window - 1]["close"]) / (
                candles[i + window - 1]["close"] or 1.0
            )
            matches.append(future_ret)

    if not matches:
        return {"count": 0, "up_pct": 33, "flat_pct": 34, "down_pct": 33, "horizon": horizon}

    up = sum(1 for r in matches if r > 0.008)
    down = sum(1 for r in matches if r < -0.008)
    flat = len(matches) - up - down
    n = len(matches)
    up_pct = round(up / n * 100)
    down_pct = round(down / n * 100)
    flat_pct = max(0, 100 - up_pct - down_pct)
    return {
        "count": n,
        "up_pct": up_pct,
        "flat_pct": flat_pct,
        "down_pct": down_pct,
        "horizon": horizon,
    }


def evaluate_plan_risk_gate(
    side: str,
    price: float,
    entry_low: float,
    entry_high: float,
    stop_loss: float,
    t1: float,
    t2: float,
    atr14: float,
    dual_ma: Dict[str, Any] = None,
    htf_lock: Dict[str, Any] = None,
    crash_lock: bool = False,
) -> Dict[str, Any]:
    """Deterministic monotonic hard risk gate (GO -> GO_SMALLER -> NO_GO). Never loosens a stricter rule."""
    order = {"NO_GO": 0, "GO_SMALLER": 1, "GO": 2}
    verdict = "GO"
    size_factor = 1.0
    reason_items: List[tuple] = []  # (severity_order, rz, re)

    def downgrade(target: str, factor: float, rz: str, re: str) -> None:
        nonlocal verdict, size_factor
        sev = order[target]
        if sev < order[verdict]:
            verdict = target
        size_factor = min(size_factor, factor)
        if not any(item[1] == rz for item in reason_items):
            reason_items.append((sev, rz, re))

    entry_mid = (entry_low + entry_high) / 2.0
    risk_dist = abs(entry_mid - stop_loss)
    rr_t1 = round(abs(t1 - entry_mid) / risk_dist, 2) if risk_dist > 0 else 0.0
    rr_t2 = round(abs(t2 - entry_mid) / risk_dist, 2) if risk_dist > 0 else 0.0
    stop_atr = round(risk_dist / atr14, 2) if atr14 > 0 else 1.0
    chase_atr = round(abs(price - entry_mid) / atr14, 2) if atr14 > 0 else 0.0

    fast_val = float((dual_ma or {}).get("fast_val") or 0.0)
    ma_gap_pct = round((price - fast_val) / fast_val * 100.0, 2) if fast_val > 0 else 0.0
    ma_gap_atr = round((price - fast_val) / atr14, 2) if (atr14 > 0 and fast_val > 0) else 0.0
    ma_trend = (dual_ma or {}).get("trend", "")

    # 1. Geometry validity
    geom_ok = (stop_loss < entry_mid < t1) if side == "bull" else (t1 < entry_mid < stop_loss)
    if (not geom_ok) or risk_dist <= 0:
        downgrade("NO_GO", 0.0, "入场/止损/目标价位倒挂", "Invalid entry/stop/target levels")

    # 2. Crash breaker
    if side == "bull" and crash_lock:
        downgrade("NO_GO", 0.0, "触发暴跌熔断 · 禁接飞刀", "Crash lock active · no knife catching")

    # 3. Trend & HTF alignment
    if side == "bull":
        if ma_trend in ("bearish", "rebound", "rebound_short", "oversold"):
            downgrade("NO_GO", 0.0, "20/60 空头排列 · 禁逆势抄底", "20/60 bearish · do not catch falling knife")
        elif ma_trend == "tangled":
            downgrade("GO_SMALLER", 0.5, "均线缠绕震荡 · 仅限轻仓", "MAs tangled · cut size 50%")
        if htf_lock and htf_lock.get("locked"):
            iv_zh = htf_lock.get("interval_zh", "大周期")
            iv_en = str(htf_lock.get("interval", "HTF")).upper()
            downgrade("NO_GO", 0.0, f"{iv_zh}大势未解锁 · 别追多", f"{iv_en} locked · no long")
    else:
        if ma_trend in ("bullish", "pullback_buy", "overextended"):
            downgrade("NO_GO", 0.0, "20/60 多头排列 · 禁逆势摸顶", "20/60 bullish · do not short uptrend")
        elif ma_trend == "tangled":
            downgrade("GO_SMALLER", 0.5, "均线缠绕震荡 · 仅限轻仓", "MAs tangled · cut size 50%")
        if htf_lock and (not htf_lock.get("locked")) and htf_lock.get("trend") in ("bullish", "pullback_buy", "overextended"):
            iv_zh = htf_lock.get("interval_zh", "大周期")
            iv_en = str(htf_lock.get("interval", "HTF")).upper()
            downgrade("GO_SMALLER", 0.5, f"{iv_zh}偏多 · 做空仅限轻仓", f"{iv_en} bullish · size down short")

    # 4. Reward-to-Risk floor
    if rr_t1 < 1.0 and rr_t2 < 1.5:
        downgrade("NO_GO", 0.0, f"盈亏比过低 (T1 {rr_t1}:1 / T2 {rr_t2}:1 < 1.5)", f"R:R too low (T2 {rr_t2}:1 < 1.5)")
    elif rr_t1 < 1.5:
        downgrade("GO_SMALLER", 0.5, f"T1 盈亏比偏低 ({rr_t1}:1，需拿至 T2 {rr_t2}:1)", f"T1 R:R tight ({rr_t1}:1; T2 {rr_t2}:1)")

    # 5. Stop width vs ATR (anti-wick)
    if atr14 > 0 and stop_atr < 0.5:
        downgrade("NO_GO", 0.0, f"止损过窄 ({stop_atr} ATR < 0.5) · 易被插针扫损", f"Stop too tight ({stop_atr} ATR < 0.5)")
    elif atr14 > 0 and stop_atr < 0.8:
        downgrade("GO_SMALLER", 0.5, f"止损偏紧 ({stop_atr} ATR) · 建议减半轻仓", f"Tight stop ({stop_atr} ATR) · size down")

    # 6. Don't chase / MA overextension (ATR-normalized across timeframes)
    if side == "bull":
        if (atr14 > 0 and ma_gap_atr >= 2.2) or (atr14 <= 0 and ma_gap_pct >= 6.0) or (atr14 > 0 and chase_atr > 1.5):
            downgrade("NO_GO", 0.0, f"乖离过大 (距黄线 {ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · 别追高", f"Overextended ({ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · don't chase")
        elif (atr14 > 0 and ma_gap_atr >= 1.3) or (atr14 <= 0 and ma_gap_pct >= 3.5) or (atr14 > 0 and chase_atr > 1.0):
            downgrade("GO_SMALLER", 0.5, f"高于黄线 ({ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · 轻仓防回调", f"Extended above MA ({ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · size down")
    else:
        if (atr14 > 0 and ma_gap_atr <= -2.2) or (atr14 <= 0 and ma_gap_pct <= -6.0) or (atr14 > 0 and chase_atr > 1.5):
            downgrade("NO_GO", 0.0, f"超跌乖离过大 (距黄线 {ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · 别在地板追空", f"Oversold ({ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · don't chase shorts")
        elif (atr14 > 0 and ma_gap_atr <= -1.3) or (atr14 <= 0 and ma_gap_pct <= -3.5) or (atr14 > 0 and chase_atr > 1.0):
            downgrade("GO_SMALLER", 0.5, f"已偏离黄线 ({ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · 轻仓防反抽", f"Extended below MA ({ma_gap_pct:+.1f}% / {ma_gap_atr:+.1f} ATR) · size down")

    labels = {
        "GO": ("可做", "GO"),
        "GO_SMALLER": ("轻仓", "GO SMALLER"),
        "NO_GO": ("别追", "NO-GO"),
    }
    label_zh, label_en = labels[verdict]

    # Sort strictly by severity so summary_zh / reasons_zh[0] always shows the most severe block/warning
    reason_items.sort(key=lambda item: item[0])
    reasons_zh = [item[1] for item in reason_items]
    reasons_en = [item[2] for item in reason_items]

    if not reasons_zh:
        summary_zh = f"顺势 · 赔率 {rr_t1}:1 · 止损 {stop_atr} ATR 合格"
        summary_en = f"Aligned · R:R {rr_t1}:1 · Stop {stop_atr} ATR OK"
        reasons_zh = [summary_zh]
        reasons_en = [summary_en]
    else:
        summary_zh = reasons_zh[0]
        summary_en = reasons_en[0]

    return {
        "verdict": verdict,
        "label_zh": label_zh,
        "label_en": label_en,
        "size_factor": size_factor,
        "rr_t1": rr_t1,
        "rr_t2": rr_t2,
        "stop_atr": stop_atr,
        "chase_atr": chase_atr,
        "ma_gap_pct": ma_gap_pct,
        "atr14": round(atr14, 4),
        "summary_zh": summary_zh,
        "summary_en": summary_en,
        "reasons_zh": reasons_zh[:3],
        "reasons_en": reasons_en[:3],
    }


def apply_htf_to_risk_gates(
    plans: Dict[str, Any],
    htf_lock: Dict[str, Any],
    price: float,
    dual_ma: Dict[str, Any] = None,
    crash_lock: bool = False,
) -> None:
    """Re-evaluate bull_plan and bear_plan risk_gates with HTF lock & crash lock applied."""
    if not plans:
        return
    for key in ("bull_plan", "bear_plan"):
        plan = plans.get(key)
        if not plan:
            continue
        atr14 = float((plan.get("risk_gate") or {}).get("atr14") or plans.get("atr14") or 0.0)
        plan["risk_gate"] = evaluate_plan_risk_gate(
            side=plan["side"],
            price=price,
            entry_low=float(plan["entry_low"]),
            entry_high=float(plan["entry_high"]),
            stop_loss=float(plan["stop_loss"]),
            t1=float(plan["t1"]),
            t2=float(plan["t2"]),
            atr14=atr14,
            dual_ma=dual_ma,
            htf_lock=htf_lock,
            crash_lock=crash_lock,
        )


def _build_trade_plans(
    candles: List[Dict[str, Any]],
    centers: List[Dict[str, Any]],
    strokes: List[Dict[str, Any]],
    dual_ma: Dict[str, Any] = None,
    interval: str = "1h",
) -> Dict[str, Any]:
    last_c = candles[-1]
    price = float(last_c["close"])
    last_t = last_c["time"]
    dt = (candles[-1]["time"] - candles[-2]["time"]) if len(candles) >= 2 else 3600

    prof = get_timeframe_profile(interval)
    atr_list = _compute_atr14(candles, 14)
    atr14 = float(atr_list[-1]) if (atr_list and atr_list[-1] > 0) else price * 0.01

    lb = candles[-min(len(candles), prof["lookback"]):]
    recent_high = max(float(c["high"]) for c in lb)
    recent_low = min(float(c["low"]) for c in lb)

    zg = float(centers[-1]["zg"]) if centers else price + atr14 * 1.2
    zd = float(centers[-1]["zd"]) if centers else price - atr14 * 1.2
    fast_v = float((dual_ma or {}).get("fast_val") or 0.0)
    ma_trend = (dual_ma or {}).get("trend", "")

    half_w = min(atr14 * prof["entry_atr"], price * 0.025)

    # 多头入场锚定：顺势近20均线 / 中枢下沿 ZD / 现价
    if ma_trend in ("bullish", "pullback_buy", "pullback") and fast_v > 0 and abs(fast_v - price) <= atr14 * 0.85:
        b_anchor = fast_v
    elif centers and abs(zd - price) <= atr14 * 0.85:
        b_anchor = zd
    else:
        b_anchor = price
    b_entry_low = round(max(price * 0.5, b_anchor - half_w), 4)
    b_entry_high = round(b_anchor + half_w * 0.8, 4)
    b_mid = (b_entry_low + b_entry_high) / 2.0

    # 空头入场锚定：空头/反抽近20均线 / 中枢上沿 ZG / 现价
    if ma_trend in ("bearish", "rebound") and fast_v > 0 and abs(fast_v - price) <= atr14 * 0.85:
        s_anchor = fast_v
    elif centers and abs(zg - price) <= atr14 * 0.85:
        s_anchor = zg
    else:
        s_anchor = price
    s_entry_low = round(max(price * 0.5, s_anchor - half_w * 0.8), 4)
    s_entry_high = round(s_anchor + half_w, 4)
    s_mid = (s_entry_low + s_entry_high) / 2.0

    # 分周期 ATR + 近端结构极值止损
    sw = candles[-min(len(candles), 16):]
    sw_low = min(float(c["low"]) for c in sw)
    sw_high = max(float(c["high"]) for c in sw)
    min_sl = max(atr14 * prof["sl_min_atr"], price * 0.003)
    max_sl = max(min_sl, min(atr14 * prof["sl_max_atr"], price * prof["max_stop_pct"]))
    default_sl_dist = atr14 * ((prof["sl_min_atr"] + prof["sl_max_atr"]) / 2.0)

    b_raw_sl = (b_mid - (sw_low - atr14 * 0.2)) if sw_low < b_mid else default_sl_dist
    b_risk = max(min_sl, min(max_sl, b_raw_sl))
    b_stop = round(max(price * 0.55, b_mid - b_risk), 4)
    b_risk = max(b_mid - b_stop, price * 0.002)

    s_raw_sl = ((sw_high + atr14 * 0.2) - s_mid) if sw_high > s_mid else default_sl_dist
    s_risk = max(min_sl, min(max_sl, s_raw_sl))
    s_stop = round(s_mid + s_risk, 4)
    s_risk = max(s_stop - s_mid, price * 0.002)

    # 收集历史结构锚点（中枢边界、近12笔高低点、回看区间极值），在合理盈亏比窗内自动吸附
    struct_cands: List[float] = [recent_low, recent_high]
    for c in centers[-6:]:
        struct_cands.extend([float(c["zg"]), float(c["zd"]), float(c["gg"]), float(c["dd"])])
    for st in strokes[-12:]:
        struct_cands.extend([float(st["start_price"]), float(st["end_price"])])

    def _pick_target(
        mid: float,
        risk: float,
        side: str,
        mult: float,
        max_pct: float,
        floor_ratio: float,
        min_from: float | None = None,
        min_rr_floor: float = 0.0,
    ) -> float:
        base_dist = min(risk * mult, mid * max_pct)
        if min_rr_floor > 0:
            base_dist = max(base_dist, min(risk * min_rr_floor, mid * max_pct))
        base_px = (mid + base_dist) if side == "bull" else max(mid * floor_ratio, mid - base_dist)
        lo_d = max(base_dist * 0.85, risk * min_rr_floor if min_rr_floor > 0 else 0.0)
        hi_d = min(base_dist * 1.28, mid * max_pct)
        snapped: List[float] = []
        for cand in struct_cands:
            if cand <= 0:
                continue
            d = (cand - mid) if side == "bull" else (mid - cand)
            if lo_d <= d <= hi_d:
                if side == "bull" and (min_from is None or cand >= min_from):
                    snapped.append(cand)
                elif side == "bear" and cand >= mid * floor_ratio and (min_from is None or cand <= min_from):
                    snapped.append(cand)
        if snapped:
            return min(snapped, key=lambda x: abs(x - base_px))
        if side == "bull" and min_from is not None:
            return max(base_px, min_from)
        if side == "bear" and min_from is not None:
            return max(mid * floor_ratio, min(base_px, min_from))
        return base_px

    b_t1 = round(_pick_target(b_mid, b_risk, "bull", prof["rr1"], prof["max_t2_pct"] * 0.68, 0.5, min_rr_floor=1.5), 4)
    b_t2 = round(_pick_target(b_mid, b_risk, "bull", prof["rr2"], prof["max_t2_pct"], 0.5, min_from=b_t1 + b_risk * 0.55), 4)
    b_triggered = b_entry_low <= price <= b_entry_high or price > zd

    s_t1 = round(_pick_target(s_mid, s_risk, "bear", prof["rr1"], prof["max_t2_pct"] * 0.68, 0.40, min_rr_floor=1.5), 4)
    s_t2 = round(_pick_target(s_mid, s_risk, "bear", prof["rr2"], prof["max_t2_pct"], 0.25, min_from=s_t1 - s_risk * 0.55), 4)
    if s_t2 >= s_t1:
        s_t2 = round(max(price * 0.25, s_t1 - s_risk * 0.6), 4)
    s_triggered = s_entry_low <= price <= s_entry_high or price < zg

    def _make_path(
        side: str,
        entry_low: float,
        entry_high: float,
        target_1: float,
        target_2: float,
        stop_loss: float,
    ) -> Dict[str, List[Dict[str, Any]]]:
        entry_mid = (entry_low + entry_high) / 2.0
        if side == "bull":
            stop_dist = max(price - stop_loss, price * 0.004)
            step_back = min(atr14 * 0.6, stop_dist * 0.55)
            retest_floor = stop_loss + max(entry_mid - stop_loss, stop_dist) * 0.35
            retest_pt = round(max(min(entry_low, price - step_back * 0.5), retest_floor), 4)
            primary = [
                {"time": last_t, "value": round(price, 4)},
                {"time": last_t + dt * 3, "value": retest_pt},
                {"time": last_t + dt * 7, "value": target_1},
                {"time": last_t + dt * 12, "value": target_2},
            ]
            secondary = [
                {"time": last_t, "value": round(price, 4)},
                {"time": last_t + dt * 4, "value": round((price + stop_loss) / 2.0, 4)},
                {"time": last_t + dt * 8, "value": stop_loss},
                {"time": last_t + dt * 11, "value": round(max(price * 0.2, stop_loss - stop_dist * 0.25), 4)},
            ]
        else:
            stop_dist = max(stop_loss - price, price * 0.004)
            step_up = min(atr14 * 0.6, stop_dist * 0.55)
            retest_cap = stop_loss - max(stop_loss - entry_mid, stop_dist) * 0.35
            retest_pt = round(min(max(entry_high, price + step_up * 0.5), retest_cap), 4)
            primary = [
                {"time": last_t, "value": round(price, 4)},
                {"time": last_t + dt * 3, "value": retest_pt},
                {"time": last_t + dt * 7, "value": target_1},
                {"time": last_t + dt * 12, "value": target_2},
            ]
            secondary = [
                {"time": last_t, "value": round(price, 4)},
                {"time": last_t + dt * 4, "value": round((price + stop_loss) / 2.0, 4)},
                {"time": last_t + dt * 8, "value": stop_loss},
                {"time": last_t + dt * 11, "value": round(stop_loss + stop_dist * 0.25, 4)},
            ]
        return {"primary": primary, "secondary": secondary}

    ma_trend = dual_ma.get("trend", "") if dual_ma else ""
    bull_locked = ma_trend in ("bearish", "rebound", "tangled")
    bull_status = (
        "大势锁死 · 禁止抄底"
        if ma_trend in ("bearish", "rebound")
        else ("缠绕震荡 · 观望" if ma_trend == "tangled" else ("已触发" if b_triggered else "等待触发"))
    )

    bull_gate = evaluate_plan_risk_gate(
        side="bull",
        price=price,
        entry_low=b_entry_low,
        entry_high=b_entry_high,
        stop_loss=b_stop,
        t1=b_t1,
        t2=b_t2,
        atr14=atr14,
        dual_ma=dual_ma,
    )
    bear_gate = evaluate_plan_risk_gate(
        side="bear",
        price=price,
        entry_low=s_entry_low,
        entry_high=s_entry_high,
        stop_loss=s_stop,
        t1=s_t1,
        t2=s_t2,
        atr14=atr14,
        dual_ma=dual_ma,
    )

    return {
        "atr14": round(atr14, 4),
        "interval": interval,
        "timeframe_profile": prof,
        "bull_plan": {
            "side": "bull",
            "interval": interval,
            "status": bull_status,
            "locked": bull_locked,
            "entry_low": b_entry_low,
            "entry_high": b_entry_high,
            "t1": b_t1,
            "t2": b_t2,
            "stop_loss": b_stop,
            "stop_pct": round((b_stop - b_mid) / b_mid * 100.0, 2) if b_mid else 0.0,
            "t1_pct": round((b_t1 - b_mid) / b_mid * 100.0, 2) if b_mid else 0.0,
            "t2_pct": round((b_t2 - b_mid) / b_mid * 100.0, 2) if b_mid else 0.0,
            "risk_gate": bull_gate,
            "projection_paths": _make_path("bull", b_entry_low, b_entry_high, b_t1, b_t2, b_stop),
        },
        "bear_plan": {
            "side": "bear",
            "interval": interval,
            "status": "已触发" if s_triggered else "等待触发",
            "entry_low": s_entry_low,
            "entry_high": s_entry_high,
            "t1": s_t1,
            "t2": s_t2,
            "stop_loss": s_stop,
            "stop_pct": round((s_stop - s_mid) / s_mid * 100.0, 2) if s_mid else 0.0,
            "t1_pct": round((s_t1 - s_mid) / s_mid * 100.0, 2) if s_mid else 0.0,
            "t2_pct": round((s_t2 - s_mid) / s_mid * 100.0, 2) if s_mid else 0.0,
            "risk_gate": bear_gate,
            "projection_paths": _make_path("bear", s_entry_low, s_entry_high, s_t1, s_t2, s_stop),
        },
    }


def _build_buy_advice(
    candles: List[Dict[str, Any]],
    dual_ma: Dict[str, Any],
    bull_pct: int,
    last_center: Any,
    signals: List[Dict[str, Any]],
    plans: Dict[str, Any],
    interval: str = "1h",
) -> Dict[str, Any]:
    price = candles[-1]["close"]
    ma_trend = dual_ma["trend"]
    ma_name = f"{dual_ma['ma_type'].upper()}{dual_ma['fast_period']}/{dual_ma['slow_period']}"
    bull_plan = plans["bull_plan"]

    score = 0
    reasons_zh: List[str] = []
    reasons_en: List[str] = []

    # 1. 双均线大势锁 + 麻绳区过滤 + 回踩买点
    fast_v = dual_ma["fast_val"]
    slow_v = dual_ma["slow_val"]
    if ma_trend == "tangled":
        score -= 10
        reasons_zh.append(f"{ma_name} 处于麻绳缠绕区（剪刀差仅 {dual_ma['spread_pct']:+.2f}%），铁律空仓防磨损")
        reasons_en.append(f"{ma_name} tangled in chop ({dual_ma['spread_pct']:+.2f}%); stay flat")
    elif ma_trend == "pullback_buy":
        score += 45
        reasons_zh.append(f"{ma_name} 多头发散且回踩快线 ({fast_v}) 附近，触发「回踩确认买点」")
        reasons_en.append(f"{ma_name} bullish pullback near fast MA ({fast_v}); ideal entry zone")
    elif ma_trend == "overextended":
        score += 10
        reasons_zh.append(f"{ma_name} 多头但乖离率偏高（+{dual_ma.get('dist_fast_pct', 0):.2f}%），勿追高，等回踩快线")
        reasons_en.append(f"{ma_name} overextended (+{dual_ma.get('dist_fast_pct', 0):.2f}%); wait for pullback")
    elif ma_trend == "bullish":
        score += 32
        reasons_zh.append(f"{ma_name} 呈多头排列，大势锁解锁（剪刀差 {dual_ma['spread_pct']:+.2f}%）")
        reasons_en.append(f"{ma_name} bullishly aligned; trend lock open ({dual_ma['spread_pct']:+.2f}%)")
    elif ma_trend == "pullback":
        score += 15
        reasons_zh.append(f"{ma_name} 回踩测试慢线 ({slow_v}) 支撑，有效守住再考虑分批")
        reasons_en.append(f"{ma_name} testing slow MA ({slow_v}) support")
    elif ma_trend in ("rebound", "rebound_short"):
        score -= 25
        reasons_zh.append(f"{ma_name} 处于空头大势锁下的反抽，任何反弹一律不追")
        reasons_en.append(f"{ma_name} bearish lock rebound; do not chase")
    else:
        score -= 45
        reasons_zh.append(f"{ma_name} 空头大势锁死（快线 < 慢线），100% 空仓观望")
        reasons_en.append(f"{ma_name} bearish trend lock (Fast < Slow); 100% flat")

    # 2. 缠论结构偏向与中枢位置
    if bull_pct >= 60:
        score += 30
        reasons_zh.append(f"多空结构倾向偏多（{bull_pct}%），结构共振较强")
        reasons_en.append(f"Structure bias strongly bullish ({bull_pct}%)")
    elif bull_pct >= 52:
        score += 15
        reasons_zh.append(f"结构略偏多（{bull_pct}%），可结合回踩确认")
        reasons_en.append(f"Structure mildly bullish ({bull_pct}%)")
    else:
        score -= 20
        reasons_zh.append(f"空方结构占优（多方仅 {bull_pct}%），等待右侧企稳信号")
        reasons_en.append(f"Bearish structure dominant (Bull {bull_pct}%); wait for reversal")

    if last_center:
        if price > last_center["zg"]:
            score += 15
            reasons_zh.append(f"价格位于中枢上沿 ZG ({last_center['zg']}) 上方，关注三买回踩")
            reasons_en.append(f"Price above center ZG ({last_center['zg']}); watch 3rd-buy retest")
        elif price < last_center["zd"]:
            score -= 15
            reasons_zh.append(f"价格跌破中枢下沿 ZD ({last_center['zd']})，谨防延续下探")
            reasons_en.append(f"Price below center ZD ({last_center['zd']}); downside risk")
        else:
            reasons_zh.append(f"价格在中枢区间 ({last_center['zd']} - {last_center['zg']}) 内震荡")
            reasons_en.append(f"Consolidating inside center ({last_center['zd']} - {last_center['zg']})")

    # 3. 近期背驰信号加减分
    if signals:
        last_sig = signals[-1]
        if last_sig["type"] == "bottom_div":
            score += 15
            reasons_zh.append("近期出现底背驰力度衰竭信号，存在反弹/反转预期")
            reasons_en.append("Recent bottom divergence detected; rebound potential")
        elif last_sig["type"] == "top_div":
            score -= 15
            reasons_zh.append("近期出现顶背驰力度减弱信号，注意追高风险")
            reasons_en.append("Recent top divergence detected; avoid chasing highs")

    confidence = max(12, min(94, 50 + score))

    # 硬性大势锁与麻绳缠绕保护 + V3.2 暴跌熔断防接飞刀
    crash_lock = False
    if interval in ("4h", "1d", "1w") and len(candles) >= 4:
        ref3 = candles[-4]["close"]
        ret_3 = ((price - ref3) / ref3 * 100.0) if ref3 else 0.0
        last_high = candles[-1]["high"]
        flush_pct = ((price - last_high) / last_high * 100.0) if last_high else 0.0
        if ret_3 <= -10.0 or flush_pct <= -6.0:
            crash_lock = True
            reasons_zh.insert(0, f"触发 V3.2 暴跌熔断（3K跌幅 {ret_3:+.1f}% / 冲高回落 {flush_pct:+.1f}%），严禁左侧接飞刀")
            reasons_en.insert(0, f"V3.2 Crash Breaker active ({ret_3:+.1f}% / flush {flush_pct:+.1f}%); no catching knives")

    if crash_lock:
        action, action_zh, action_en = "AVOID", "暴跌熔断 · 禁接飞刀", "CRASH LOCK · NO KNIFE"
        pos_zh, pos_en = "建议 0% 空仓冷却（触发暴跌熔断锁，等右侧止跌放量阳线）", "0% Cash (Crash Breaker Cooldown)"
    elif ma_trend in ("bearish", "rebound", "rebound_short", "oversold"):
        action, action_zh, action_en = "AVOID", "大势锁死 · 空仓", "BEAR LOCK · FLAT"
        pos_zh, pos_en = "建议 0% 空仓观望（绝不逆势抄底）", "0% Cash (Strict Trend Lock)"
    elif ma_trend == "tangled":
        action, action_zh, action_en = "WAIT", "缠绕震荡 · 观望", "CHOP · WAIT"
        pos_zh, pos_en = "建议 0% 空仓等待均线发散开口", "0% Cash (Wait for Expansion)"
    elif ma_trend == "overextended":
        action, action_zh, action_en = "WAIT", "勿追高 · 等回踩", "WAIT PULLBACK"
        pos_zh, pos_en = f"等回踩 {fast_v} 附近再分批介入", f"Wait pullback near {fast_v}"
    elif score >= 45:
        action, action_zh, action_en = "BUY", "建议买入", "BUY"
        pos_zh, pos_en = "建议 40%-50%（盈利+15%先锁一半，底仓移动保本）", "40%-50% (Lock 50% at +15%)"
    elif score >= 15:
        action, action_zh, action_en = "ACCUMULATE", "逢低分批", "ACCUMULATE"
        pos_zh, pos_en = f"建议 20%-30%（贴近 {fast_v} 轻仓试多）", f"20%-30% near {fast_v}"
    else:
        action, action_zh, action_en = "WAIT", "观望等待", "WAIT"
        pos_zh, pos_en = "建议 0%-10%（等待结构共振）", "0%-10% (Wait confirmation)"

    if action == "AVOID":
        confidence = min(confidence, 35)
    elif action == "WAIT":
        confidence = min(confidence, 55)

    ma_entry_low = round(min(fast_v * 0.995, bull_plan["entry_low"]), 4)
    ma_entry_high = round(max(fast_v * 1.003, price if ma_trend == "pullback_buy" else fast_v * 1.003), 4)
    ma_stop = round(min(slow_v * 0.99, bull_plan["stop_loss"]), 4) if slow_v else bull_plan["stop_loss"]

    entry_ref = (ma_entry_low + ma_entry_high) / 2.0 if ma_entry_high else price
    raw_stop_dist = abs(entry_ref - ma_stop) / entry_ref * 100.0 if entry_ref else 5.0
    stop_dist_pct = round(max(1.2, min(20.0, raw_stop_dist)), 2)
    risk_parity_pct = 0.0 if action in ("AVOID", "WAIT") else min(25.0, round(1.5 / max(stop_dist_pct / 100.0, 0.015), 1))

    return {
        "action": action,
        "action_zh": action_zh,
        "action_en": action_en,
        "confidence": confidence,
        "position_zh": pos_zh,
        "position_en": pos_en,
        "entry_low": ma_entry_low,
        "entry_high": ma_entry_high,
        "target_price": bull_plan["t1"],
        "stop_loss": ma_stop,
        "stop_dist_pct": stop_dist_pct,
        "risk_parity_pct": risk_parity_pct,
        "crash_lock": crash_lock,
        "reasons_zh": reasons_zh[:3],
        "reasons_en": reasons_en[:3],
    }


def _round_strike(price: float, side: str) -> float:
    """按标的价格粒度自动计算平值/浅虚值1档参考行权价"""
    if price >= 20000:
        step = 1000.0
    elif price >= 1000:
        step = 50.0
    elif price >= 100:
        step = 5.0
    elif price >= 10:
        step = 1.0
    else:
        step = 0.5
    if side == "CALL":
        return round(math.ceil(price / step) * step, 2)
    return round(math.floor(price / step) * step, 2)


def _build_options_advice(
    candles: List[Dict[str, Any]],
    dual_ma: Dict[str, Any],
    market: str = "crypto",
    interval: str = "1h",
) -> Dict[str, Any]:
    price = float(candles[-1]["close"])
    ma_trend = dual_ma["trend"]
    fast_v = float(dual_ma["fast_val"])
    slow_v = float(dual_ma["slow_val"])
    dist_fast = dual_ma.get("dist_fast_pct", 0.0)
    atr_list = _compute_atr14(candles, 14)
    atr14 = float(atr_list[-1]) if atr_list else 0.0
    prof = get_timeframe_profile(interval)
    dte_zh = prof["dte_crypto_zh"] if market == "crypto" else prof["dte_us_zh"]
    dte_en = prof["dte_crypto_en"] if market == "crypto" else prof["dte_us_en"]

    if ma_trend == "tangled":
        return {
            "signal": "NO_TRADE",
            "signal_zh": "禁止买期权 · 防时间归零",
            "signal_en": "NO OPTIONS · CHOP",
            "direction": "NONE",
            "strike": _round_strike(price, "CALL"),
            "dte_zh": dte_zh,
            "dte_en": dte_en,
            "entry_trigger_zh": "等待黄线/蓝线张口发散后再入场",
            "entry_trigger_en": "Wait for MA expansion before buying options",
            "size_zh": "0% 空仓观望（横盘 Theta 每天掉血）",
            "size_en": "0% Cash (Theta decay in chop)",
            "rule_zh": "均线麻绳缠绕期买期权最容易两边亏时间价值，坚决空仓等方向。",
            "rule_en": "Avoid buying options during tangled chop.",
        }

    if ma_trend in ("pullback_buy", "bullish"):
        side = "CALL"
        strike = _round_strike(price * 1.01, "CALL")
        trigger_low = round(fast_v * 0.994, 2)
        trigger_high = round(fast_v * 1.008, 2)
        return {
            "signal": "BUY_CALL",
            "signal_zh": "可买 Call（看涨期权）",
            "signal_en": "BUY CALL",
            "direction": side,
            "strike": strike,
            "dte_zh": dte_zh,
            "dte_en": dte_en,
            "entry_trigger_zh": f"回踩黄线 {trigger_low} - {trigger_high} 企稳买入",
            "entry_trigger_en": f"Buy Call near {trigger_low} - {trigger_high}",
            "size_zh": "总资金 2%~5%（浅虚值/平值，Delta 0.45 左右）",
            "size_en": "2%-5% capital (ATM / 1-step OTM)",
            "rule_zh": f"权利金 +50%~100% 先卖一半回本；若标的有效跌破蓝线 ({slow_v}) 或亏损 -40% 止损。",
            "rule_en": f"Take half at +50-100%; stop if underlying breaks {slow_v}.",
        }

    if ma_trend == "overextended":
        strike = _round_strike(fast_v * 1.01, "CALL")
        return {
            "signal": "WAIT_IV",
            "signal_zh": "勿追 Call · 等回踩黄线买",
            "signal_en": "WAIT PULLBACK FOR CALL",
            "direction": "CALL",
            "strike": strike,
            "dte_zh": dte_zh,
            "dte_en": dte_en,
            "entry_trigger_zh": f"等待回踩黄线 {fast_v} 附近再买 Call",
            "entry_trigger_en": f"Wait pullback to {fast_v} for Call",
            "size_zh": "0% 等待（暴涨后 IV 偏高，追高易被双杀）",
            "size_en": "0% Wait (High IV after spike)",
            "rule_zh": "急涨后隐含波动率太贵，等回踩黄线降温时买 Call 性价比最高。",
            "rule_en": "Wait for IV cool-off on pullback to fast MA.",
        }

    # 空头方向：区分「反抽黄线买 Put」vs「跌太远勿追 Put」
    strike = _round_strike(price * 0.99, "PUT")
    bounce_band = max(atr14 * 0.85, price * 0.015)
    if abs(price - fast_v) <= bounce_band:
        trigger_low = round(fast_v - max(atr14 * 0.25, fast_v * 0.008), 2)
        trigger_high = round(fast_v + max(atr14 * 0.25, fast_v * 0.008), 2)
        return {
            "signal": "BUY_PUT",
            "signal_zh": "可买 Put（看跌期权）",
            "signal_en": "BUY PUT",
            "direction": "PUT",
            "strike": strike,
            "dte_zh": dte_zh,
            "dte_en": dte_en,
            "entry_trigger_zh": f"反抽黄线 {trigger_low} - {trigger_high} 受阻买入 Put",
            "entry_trigger_en": f"Buy Put on rejection near {trigger_low} - {trigger_high}",
            "size_zh": "总资金 2%~5%（浅虚值/平值，Delta -0.45 左右）",
            "size_en": "2%-5% capital (ATM / 1-step OTM Put)",
            "rule_zh": f"权利金 +50%~100% 先卖一半回本；若标的站回蓝线 ({slow_v}) 上方或亏损 -40% 止损。",
            "rule_en": f"Take half at +50-100%; stop if underlying reclaims {slow_v}.",
        }

    return {
        "signal": "WAIT_IV",
        "signal_zh": "勿追 Put · 等反抽黄线买",
        "signal_en": "WAIT BOUNCE FOR PUT",
        "direction": "PUT",
        "strike": _round_strike(fast_v * 0.99, "PUT"),
        "dte_zh": dte_zh,
        "dte_en": dte_en,
        "entry_trigger_zh": f"等反抽到黄线 {fast_v} 附近受阻再买 Put",
        "entry_trigger_en": f"Wait bounce to {fast_v} to buy Put",
        "size_zh": f"0% 等待（当前偏离黄线 {dist_fast:+.2f}%，跌太远买 Put 权利金太贵）",
        "size_en": f"0% Wait ({dist_fast:+.2f}% below fast MA)",
        "rule_zh": "暴跌远离黄线后买 Put 极易遇到反弹暴亏，耐心等反抽黄线受阻再出手。",
        "rule_en": "Do not chase Puts far below fast MA; wait for bounce.",
    }


def _compute_atr14(candles: List[Dict[str, Any]], period: int = 14) -> List[float]:
    if not candles:
        return []
    tr_vals: List[float] = []
    for i, c in enumerate(candles):
        h = float(c["high"])
        l = float(c["low"])
        if i == 0:
            tr_vals.append(max(0.0, h - l))
        else:
            pc = float(candles[i - 1]["close"])
            tr_vals.append(max(h - l, abs(h - pc), abs(l - pc)))
    return _sma(tr_vals, period)


def detect_absorption_signals(candles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    识别主力吸筹 / 诱多派发与插针扫损（基于成交量放大、影线拒绝比率与收盘收回位置）.
    """
    n = len(candles)
    if n < 22:
        return []

    atr14 = _compute_atr14(candles, 14)
    vol_sma20 = _sma([float(c.get("volume", 0.0) or 0.0) for c in candles], 20)
    raw_events: List[Dict[str, Any]] = []

    for i in range(20, n):
        c = candles[i]
        high = float(c["high"])
        low = float(c["low"])
        op = float(c["open"])
        cl = float(c["close"])
        rng = high - low
        atr_v = atr14[i] if i < len(atr14) else 0.0
        if rng <= 0.0 or rng < 0.55 * atr_v:
            continue

        vol = float(c.get("volume", 0.0) or 0.0)
        avg_vol = max(vol_sma20[i] if i < len(vol_sma20) else 0.0, 1e-9)
        vol_ratio = vol / avg_vol if avg_vol > 1e-9 else 1.0

        lower_wick = min(op, cl) - low
        upper_wick = high - max(op, cl)
        lower_pct = lower_wick / rng
        upper_pct = upper_wick / rng
        close_loc = (cl - low) / rng

        prev_slice = candles[max(0, i - 15):i]
        prior_low = min(float(x["low"]) for x in prev_slice)
        prior_high = max(float(x["high"]) for x in prev_slice)
        bull_sweep = (low < prior_low) and (cl > prior_low)
        bear_sweep = (high > prior_high) and (cl < prior_high)

        cand: Dict[str, Any] | None = None
        if (vol_ratio >= 1.25 or bull_sweep) and lower_pct >= 0.42 and close_loc >= 0.55:
            score = (
                min(1.0, max(0.0, (vol_ratio - 0.9) / 1.6)) * 40.0
                + min(1.0, lower_pct / 0.72) * 30.0
                + min(1.0, close_loc / 0.85) * 20.0
                + (10.0 if bull_sweep else 0.0)
            )
            if score >= 68.0:
                grade = "A" if score >= 78.0 else "B"
                label = (
                    "🧲扫损吸筹A" if (bull_sweep and grade == "A")
                    else ("🧲扫损吸筹" if bull_sweep else ("🧲主力吸筹A" if grade == "A" else "🧲下影承接"))
                )
                label_en = (
                    "Sweep Absorb A" if (bull_sweep and grade == "A")
                    else ("Sweep Absorb" if bull_sweep else ("Bull Absorb A" if grade == "A" else "Bull Absorb"))
                )
                cand = {
                    "_idx": i,
                    "time": c["time"],
                    "price": round(low, 4),
                    "type": "bull_absorb",
                    "grade": grade,
                    "score": round(score, 1),
                    "vol_ratio": round(vol_ratio, 2),
                    "sweep": bull_sweep,
                    "label": label,
                    "label_en": label_en,
                }
        elif (vol_ratio >= 1.25 or bear_sweep) and upper_pct >= 0.42 and (1.0 - close_loc) >= 0.55:
            score = (
                min(1.0, max(0.0, (vol_ratio - 0.9) / 1.6)) * 40.0
                + min(1.0, upper_pct / 0.72) * 30.0
                + min(1.0, (1.0 - close_loc) / 0.85) * 20.0
                + (10.0 if bear_sweep else 0.0)
            )
            if score >= 68.0:
                grade = "A" if score >= 78.0 else "B"
                label = (
                    "🔨诱多扫损A" if (bear_sweep and grade == "A")
                    else ("🔨诱多扫损" if bear_sweep else ("🔨主力派发A" if grade == "A" else "🔨上影派发"))
                )
                label_en = (
                    "Sweep Dist A" if (bear_sweep and grade == "A")
                    else ("Sweep Dist" if bear_sweep else ("Bear Dist A" if grade == "A" else "Bear Dist"))
                )
                cand = {
                    "_idx": i,
                    "time": c["time"],
                    "price": round(high, 4),
                    "type": "bear_absorb",
                    "grade": grade,
                    "score": round(score, 1),
                    "vol_ratio": round(vol_ratio, 2),
                    "sweep": bear_sweep,
                    "label": label,
                    "label_en": label_en,
                }

        if cand is not None:
            merged_idx = -1
            for k in range(len(raw_events) - 1, -1, -1):
                if cand["_idx"] - raw_events[k]["_idx"] > 3:
                    break
                if raw_events[k]["type"] == cand["type"]:
                    merged_idx = k
                    break
            if merged_idx >= 0:
                if cand["score"] > raw_events[merged_idx]["score"]:
                    raw_events[merged_idx] = cand
            else:
                raw_events.append(cand)

    out: List[Dict[str, Any]] = []
    for ev in raw_events[-16:]:
        ev_clean = {k: v for k, v in ev.items() if k != "_idx"}
        out.append(ev_clean)
    return out


def detect_fvg_zones(candles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    识别尚未完全回补的机构失衡缺口 (Fair Value Gap)，并实时裁剪已回补部分。
    """
    n = len(candles)
    if n < 18:
        return []

    atr14 = _compute_atr14(candles, 14)
    last_price = float(candles[-1]["close"])
    bull_zones: List[Dict[str, Any]] = []
    bear_zones: List[Dict[str, Any]] = []

    start_scan = max(15, n - 140)
    for i in range(start_scan, n):
        c0 = candles[i - 2]
        c1 = candles[i - 1]
        c2 = candles[i]
        atr_v = max(atr14[i - 1] if i - 1 < len(atr14) else 0.0, float(c1["close"]) * 0.001)
        disp_body = abs(float(c1["close"]) - float(c1["open"]))
        if disp_body < 0.55 * atr_v:
            continue

        # Bullish FVG: c2.low > c0.high
        if float(c2["low"]) > float(c0["high"]):
            orig_top = float(c2["low"])
            orig_bottom = float(c0["high"])
            total_h = orig_top - orig_bottom
            if total_h < 0.22 * atr_v:
                continue
            cur_top = orig_top
            mitigated = False
            for j in range(i + 1, n):
                j_low = float(candles[j]["low"])
                if j_low <= orig_bottom:
                    mitigated = True
                    break
                if j_low < cur_top:
                    cur_top = j_low
            rem_h = cur_top - orig_bottom
            if not mitigated and rem_h >= 0.08 * atr_v:
                fill_pct = max(0.0, min(99.0, (orig_top - cur_top) / max(total_h, 1e-9) * 100.0))
                mid = (cur_top + orig_bottom) / 2.0
                bull_zones.append({
                    "type": "bull",
                    "start_time": c1["time"],
                    "start_index": i - 1,
                    "top": round(cur_top, 4),
                    "bottom": round(orig_bottom, 4),
                    "orig_top": round(orig_top, 4),
                    "orig_bottom": round(orig_bottom, 4),
                    "ce_mid": round((orig_top + orig_bottom) / 2.0, 4),
                    "fill_pct": round(fill_pct, 1),
                    "dist_pct": round((mid - last_price) / max(last_price, 1e-9) * 100.0, 2),
                })

        # Bearish FVG: c2.high < c0.low
        elif float(c2["high"]) < float(c0["low"]):
            orig_top = float(c0["low"])
            orig_bottom = float(c2["high"])
            total_h = orig_top - orig_bottom
            if total_h < 0.22 * atr_v:
                continue
            cur_bottom = orig_bottom
            mitigated = False
            for j in range(i + 1, n):
                j_high = float(candles[j]["high"])
                if j_high >= orig_top:
                    mitigated = True
                    break
                if j_high > cur_bottom:
                    cur_bottom = j_high
            rem_h = orig_top - cur_bottom
            if not mitigated and rem_h >= 0.08 * atr_v:
                fill_pct = max(0.0, min(99.0, (cur_bottom - orig_bottom) / max(total_h, 1e-9) * 100.0))
                mid = (orig_top + cur_bottom) / 2.0
                bear_zones.append({
                    "type": "bear",
                    "start_time": c1["time"],
                    "start_index": i - 1,
                    "top": round(orig_top, 4),
                    "bottom": round(cur_bottom, 4),
                    "orig_top": round(orig_top, 4),
                    "orig_bottom": round(orig_bottom, 4),
                    "ce_mid": round((orig_top + orig_bottom) / 2.0, 4),
                    "fill_pct": round(fill_pct, 1),
                    "dist_pct": round((mid - last_price) / max(last_price, 1e-9) * 100.0, 2),
                })

    bull_zones.sort(key=lambda z: abs((z["top"] + z["bottom"]) / 2.0 - last_price))
    bear_zones.sort(key=lambda z: abs((z["top"] + z["bottom"]) / 2.0 - last_price))
    selected = bull_zones[:3] + bear_zones[:3]
    selected.sort(key=lambda z: z["start_time"])
    return selected


def compute_direction_scorecard(
    candles: List[Dict[str, Any]],
    ma_type: str = "ema",
    ma_fast: int = 20,
    ma_slow: int = 60,
    horizon: int = 12,
    precomputed_macd: List[Dict[str, Any]] | None = None,
) -> Dict[str, Any] | None:
    """
    严格无未来函数 12 根 K 线方向胜率成绩单：
    按均匀历史锚点切片（仅使用 0..i 已收盘数据），计算当时的 4 因子多空得分与均线缠绕状态，
    对比 i+12 根K线收盘涨跌，并与“过去12根纯动量外推”基线对比超额胜率。
    """
    n = len(candles)
    if n < 85:
        return None

    closes = [float(c["close"]) for c in candles]
    ma_fn = _sma if ma_type.lower() == "sma" else _ema
    fast_vals = ma_fn(closes, max(2, ma_fast))
    slow_vals = ma_fn(closes, max(3, ma_slow))
    macd = precomputed_macd if (precomputed_macd and len(precomputed_macd) == n) else compute_macd(candles)

    start = 65
    end = n - horizon - 1
    if end <= start:
        return None
    step = max(3, (end - start) // 40)

    seen = 0
    calls = 0
    abstained = 0
    hits = 0
    bull_calls = 0
    bull_hits = 0
    bear_calls = 0
    bear_hits = 0
    baseline_hits = 0
    signed_rets: List[float] = []
    recent_records: List[Dict[str, Any]] = []

    for i in range(start, end + 1, step):
        seen += 1
        entry_px = closes[i]
        exit_px = closes[i + horizon]
        if entry_px <= 0:
            abstained += 1
            continue

        f_v = fast_vals[i]
        s_v = slow_vals[i]
        spread_pct = ((f_v - s_v) / s_v * 100.0) if s_v else 0.0
        tangled = abs(spread_pct) < 0.35

        sub = candles[: i + 1]
        merged = _merge_containment(sub)
        fractals = _detect_fractals(merged)
        strokes = _build_strokes(fractals, sub)
        segments = _build_segments(strokes)
        centers = _build_centers(strokes)

        last_center = centers[-1] if centers else None
        last_seg = segments[-1] if segments else None
        last_stroke = strokes[-1] if strokes else None
        last_macd = macd[i]

        center_score = 0
        if last_center:
            mid = (last_center["zg"] + last_center["zd"]) / 2.0
            half = max((last_center["zg"] - last_center["zd"]) / 2.0, mid * 0.005)
            center_score = int(max(-30, min(30, round((entry_px - mid) / half * 18.0))))

        seg_score = 16 if (last_seg and last_seg["direction"] == "up") else (-16 if last_seg else 0)
        stroke_score = 14 if (last_stroke and last_stroke["direction"] == "up") else (-14 if last_stroke else 0)
        macd_score = int(max(-30, min(30, round((last_macd["hist"] / entry_px) * 4000.0))))

        total_score = center_score + seg_score + stroke_score + macd_score
        bull_pct = int(max(15, min(85, round(50 + total_score * 0.32))))

        if tangled:
            prediction = "neutral"
        elif bull_pct >= 56:
            prediction = "bull"
        elif bull_pct <= 44:
            prediction = "bear"
        else:
            prediction = "neutral"

        if prediction == "neutral":
            abstained += 1
            continue

        raw_ret_pct = (exit_px - entry_px) / entry_px * 100.0
        if exit_px > entry_px:
            outcome = "bull"
        elif exit_px < entry_px:
            outcome = "bear"
        else:
            outcome = "neutral"

        hit = prediction == outcome
        signed_ret = raw_ret_pct if prediction == "bull" else -raw_ret_pct
        signed_rets.append(signed_ret)

        calls += 1
        if hit:
            hits += 1
        if prediction == "bull":
            bull_calls += 1
            if hit:
                bull_hits += 1
        else:
            bear_calls += 1
            if hit:
                bear_hits += 1

        prev_px = closes[i - horizon]
        baseline_pred = "bull" if entry_px >= prev_px else "bear"
        if baseline_pred == outcome:
            baseline_hits += 1

        recent_records.append(
            {
                "time": int(candles[i]["time"]),
                "end_time": int(candles[i + horizon]["time"]),
                "prediction": prediction,
                "outcome": outcome,
                "hit": hit,
                "entry_price": round(entry_px, 4),
                "exit_price": round(exit_px, 4),
                "raw_ret_pct": round(raw_ret_pct, 2),
                "signed_ret_pct": round(signed_ret, 2),
                "bull_pct": bull_pct,
            }
        )

    win_rate = round((hits / calls * 100.0) if calls else 0.0, 1)
    bull_win_rate = round((bull_hits / bull_calls * 100.0) if bull_calls else 0.0, 1)
    bear_win_rate = round((bear_hits / bear_calls * 100.0) if bear_calls else 0.0, 1)
    baseline_win_rate = round((baseline_hits / calls * 100.0) if calls else 0.0, 1)
    edge_vs_baseline = round(win_rate - baseline_win_rate, 1)
    avg_signed_ret = round((sum(signed_rets) / len(signed_rets)) if signed_rets else 0.0, 2)

    if calls >= 10 and win_rate >= 62.0:
        grade = "A"
    elif calls >= 10 and win_rate >= 54.0:
        grade = "B"
    elif calls >= 6 and win_rate >= 46.0:
        grade = "C"
    else:
        grade = "D"

    return {
        "horizon": horizon,
        "seen": seen,
        "calls": calls,
        "abstained": abstained,
        "hits": hits,
        "win_rate": win_rate,
        "bull_calls": bull_calls,
        "bull_hits": bull_hits,
        "bull_win_rate": bull_win_rate,
        "bear_calls": bear_calls,
        "bear_hits": bear_hits,
        "bear_win_rate": bear_win_rate,
        "baseline_hits": baseline_hits,
        "baseline_win_rate": baseline_win_rate,
        "edge_vs_baseline": edge_vs_baseline,
        "avg_signed_ret_pct": avg_signed_ret,
        "grade": grade,
        "low_sample": calls < 10,
        "recent_records": recent_records[-8:],
    }


def compute_ma_backtest(
    candles: List[Dict[str, Any]],
    ma_type: str = "ema",
    ma_fast: int = 20,
    ma_slow: int = 60,
    interval: str = "1w",
    market: str = "us",
    target_years: int = 5,
) -> Dict[str, Any] | None:
    """
    严格无未来函数双均线策略回测（第 i-1 根收盘确认快慢线交叉，第 i 根开盘价成交，含双边手续费）。
    支持日线 / 周线（默认近 5 年窗口），输出「现货多/空仓」与「1x 多空双做」双模式对比买入持有。
    """
    iv = (interval or "1h").lower().strip()
    if iv not in ("1w", "1d"):
        return None

    n = len(candles)
    if n < max(ma_slow + 5, 25):
        return None

    closes = [float(c["close"]) for c in candles]
    ma_fn = _sma if (ma_type or "ema").lower() == "sma" else _ema
    fast_vals = ma_fn(closes, max(2, ma_fast))
    slow_vals = ma_fn(closes, max(3, ma_slow))

    last_ts = int(candles[-1]["time"])
    cutoff_ts = last_ts - int(target_years * 365.25 * 86400)
    min_warmup = max(2, min(ma_slow, n // 4))
    eval_start = min_warmup
    for idx in range(min_warmup, n - 4):
        if int(candles[idx]["time"]) >= cutoff_ts:
            eval_start = idx
            break
    eval_start = min(eval_start, n - 5)
    if eval_start < 1:
        return None

    start_ts = int(candles[eval_start]["time"])
    years_covered = max(0.05, (last_ts - start_ts) / (365.25 * 86400))
    fee_rate = 0.0010 if market == "crypto" else 0.0005

    bh_start_px = float(candles[eval_start]["open"] or candles[eval_start]["close"])
    if bh_start_px <= 0:
        return None
    bh_curve: List[float] = []
    bh_peak = 1.0
    bh_max_dd = 0.0
    for i in range(eval_start, n):
        c_px = float(candles[i]["close"])
        bh_eq = max(0.02, c_px / bh_start_px)
        bh_curve.append(bh_eq)
        if bh_eq > bh_peak:
            bh_peak = bh_eq
        dd = (bh_eq / bh_peak - 1.0) * 100.0
        if dd < bh_max_dd:
            bh_max_dd = dd

    bh_final = bh_curve[-1] if bh_curve else 1.0
    bh_ret_pct = (bh_final - 1.0) * 100.0
    bh_cagr_pct = (
        ((bh_final ** (1.0 / years_covered)) - 1.0) * 100.0
        if bh_final > 0 and years_covered >= 0.25
        else bh_ret_pct
    )

    def _simulate(mode: str) -> Dict[str, Any]:
        cash_eq = 1.0
        pos = 0
        entry_px = 0.0
        entry_idx = eval_start
        entry_time = start_ts
        pos_base_eq = 1.0
        prev_cash_eq = 1.0
        peak_eq = 1.0
        max_dd = 0.0
        bars_in_pos = 0
        strat_curve: List[float] = []
        trades: List[Dict[str, Any]] = []

        for i in range(eval_start, n):
            open_px = float(candles[i]["open"] or candles[i]["close"])
            if open_px <= 0:
                open_px = float(candles[i]["close"])
            sig_bull = fast_vals[i - 1] > slow_vals[i - 1]
            sig = 1 if sig_bull else (-1 if mode == "long_short" else 0)

            if sig != pos:
                if pos != 0 and entry_px > 0:
                    raw_ret = (
                        (open_px - entry_px) / entry_px
                        if pos == 1
                        else (entry_px - open_px) / entry_px
                    )
                    pos_factor = max(0.02, 1.0 + raw_ret)
                    cash_eq = max(0.02, pos_base_eq * pos_factor * (1.0 - fee_rate))
                    trade_ret_pct = (cash_eq / max(prev_cash_eq, 1e-9) - 1.0) * 100.0
                    trades.append({
                        "side": "long" if pos == 1 else "short",
                        "entry_time": int(entry_time),
                        "entry_price": round(entry_px, 4),
                        "exit_time": int(candles[i]["time"]),
                        "exit_price": round(open_px, 4),
                        "ret_pct": round(trade_ret_pct, 2),
                        "bars_held": max(1, i - entry_idx),
                        "is_open": False,
                    })
                    pos = 0
                if sig != 0 and open_px > 0:
                    prev_cash_eq = cash_eq
                    pos_base_eq = cash_eq * (1.0 - fee_rate)
                    pos = sig
                    entry_px = open_px
                    entry_idx = i
                    entry_time = int(candles[i]["time"])

            c_px = float(candles[i]["close"])
            if pos == 1 and entry_px > 0:
                mtm = max(0.02, pos_base_eq * (c_px / entry_px))
                bars_in_pos += 1
            elif pos == -1 and entry_px > 0:
                mtm = max(0.02, pos_base_eq * max(0.02, 1.0 + (entry_px - c_px) / entry_px))
                bars_in_pos += 1
            else:
                mtm = cash_eq

            strat_curve.append(mtm)
            if mtm > peak_eq:
                peak_eq = mtm
            dd = (mtm / peak_eq - 1.0) * 100.0
            if dd < max_dd:
                max_dd = dd

        closed_trades = len(trades)
        if pos != 0 and entry_px > 0:
            last_px = float(candles[-1]["close"])
            last_mtm = strat_curve[-1] if strat_curve else cash_eq
            open_ret_pct = (last_mtm / max(prev_cash_eq, 1e-9) - 1.0) * 100.0
            trades.append({
                "side": "long" if pos == 1 else "short",
                "entry_time": int(entry_time),
                "entry_price": round(entry_px, 4),
                "exit_time": last_ts,
                "exit_price": round(last_px, 4),
                "ret_pct": round(open_ret_pct, 2),
                "bars_held": max(1, (n - 1) - entry_idx),
                "is_open": True,
            })

        final_eq = strat_curve[-1] if strat_curve else 1.0
        total_ret_pct = (final_eq - 1.0) * 100.0
        cagr_pct = (
            ((final_eq ** (1.0 / years_covered)) - 1.0) * 100.0
            if final_eq > 0 and years_covered >= 0.25
            else total_ret_pct
        )

        wins = [t["ret_pct"] for t in trades if t["ret_pct"] > 0]
        losses = [abs(t["ret_pct"]) for t in trades if t["ret_pct"] < 0]
        win_rate = (len(wins) / len(trades) * 100.0) if trades else 0.0
        sum_wins = sum(wins)
        sum_losses = sum(losses)
        if sum_losses > 1e-9:
            pf = min(99.0, sum_wins / sum_losses)
        else:
            pf = 99.0 if sum_wins > 0 else 0.0

        total_bars = len(strat_curve)
        exposure_pct = (bars_in_pos / total_bars * 100.0) if total_bars else 0.0

        # Downsample equity curve to <= 52 points (preserving start & end)
        m_len = len(strat_curve)
        if m_len <= 52:
            sample_idxs = list(range(m_len))
        else:
            step = (m_len - 1) / 50.0
            sample_idxs = sorted({min(m_len - 1, int(round(k * step))) for k in range(51)} | {0, m_len - 1})

        curve_pts = [
            {
                "time": int(candles[eval_start + idx]["time"]),
                "strat": round(strat_curve[idx], 4),
                "bh": round(bh_curve[idx], 4),
            }
            for idx in sample_idxs
        ]

        return {
            "total_return_pct": round(total_ret_pct, 2),
            "cagr_pct": round(cagr_pct, 2),
            "max_drawdown_pct": round(max_dd, 2),
            "win_rate_pct": round(win_rate, 1),
            "profit_factor": round(pf, 2),
            "trade_count": len(trades),
            "closed_trades": closed_trades,
            "exposure_pct": round(exposure_pct, 1),
            "equity_curve": curve_pts,
            "trades": trades[-30:],
        }

    return {
        "interval": iv,
        "ma_label": f"{(ma_type or 'ema').upper()}{ma_fast}/{ma_slow}",
        "start_time": start_ts,
        "end_time": last_ts,
        "bars_tested": n - eval_start,
        "years_covered": round(years_covered, 2),
        "target_years": target_years,
        "insufficient_5y": years_covered < 4.5,
        "fee_bps": int(round(fee_rate * 10000)),
        "bh_return_pct": round(bh_ret_pct, 2),
        "bh_cagr_pct": round(bh_cagr_pct, 2),
        "bh_max_drawdown_pct": round(bh_max_dd, 2),
        "current_signal": "long" if fast_vals[-1] > slow_vals[-1] else "cash",
        "long_only": _simulate("long_only"),
        "long_short": _simulate("long_short"),
    }


def build_unified_decision(
    candles: List[Dict[str, Any]],
    interval: str,
    dual_ma: Dict[str, Any],
    htf_lock: Dict[str, Any] | None,
    plans: Dict[str, Any] | None,
    buy_advice: Dict[str, Any] | None,
    bull_pct: int,
    daily_ma200: float | None = None,
    htf_tangled_mode: str = "wait",
) -> Dict[str, Any]:
    """
    唯一统一决策树 (Layer 0 -> Layer 5)：
    Layer 0 暴跌熔断 -> Layer 1 大一级周期方向权限 -> Layer 2 本周期时机 ->
    Layer 3 风控闸门(最严原因优先) -> Layer 4 仓位系数(含日线 MA200 宏观半仓过滤) -> Layer 5 置信度(仅展示)。
    """
    cur_prof = get_timeframe_profile(interval)
    cur_tf_zh = cur_prof["interval_zh"]
    cur_trend = (dual_ma or {}).get("trend") or "tangled"
    htf_tf = (htf_lock or {}).get("interval") or interval
    htf_tf_zh = (htf_lock or {}).get("interval_zh") or get_timeframe_profile(htf_tf)["interval_zh"]
    htf_trend = (htf_lock or {}).get("trend") or cur_trend

    # Layer 0: 暴跌熔断
    crash_lock = bool((buy_advice or {}).get("crash_lock"))

    # Layer 1: 方向权限 (只读大一级周期 dual_ma.trend)
    rebound_only_short = False
    if htf_trend in ("bullish", "pullback_buy", "pullback", "overextended"):
        permission = "LONG_ONLY"
        perm_zh = f"{htf_tf_zh}偏多（{htf_trend}）→ 只做多"
    elif htf_trend == "rebound":
        permission = "SHORT_ONLY"
        rebound_only_short = True
        perm_zh = f"{htf_tf_zh}空头反抽（rebound）→ 只等反抽受阻做空"
    elif htf_trend in ("bearish", "rebound_short", "oversold"):
        permission = "SHORT_ONLY"
        perm_zh = f"{htf_tf_zh}空头排列（{htf_trend}）→ 只做空"
    elif htf_trend == "tangled":
        if htf_tangled_mode == "both_small":
            permission = "BOTH_SMALL"
            perm_zh = f"{htf_tf_zh}均线粘合 → 双向仅限轻仓"
        else:
            permission = "NONE"
            perm_zh = f"{htf_tf_zh}均线粘合 → 无方向观望"
    else:
        permission = "NONE"
        perm_zh = f"{htf_tf_zh}数据不足 → 观望"

    if crash_lock:
        if permission == "LONG_ONLY":
            permission = "NONE"
            perm_zh = f"{perm_zh}，但暴跌熔断已移除做多权限"
        elif permission == "BOTH_SMALL":
            permission = "SHORT_ONLY"
            perm_zh = f"{perm_zh}，暴跌熔断已移除做多权限"

    # Layer 2: 本周期时机 (严格在 permission 内寻找)
    plan_side: str | None = None
    action = "WAIT"
    timing_zh = ""
    timing_status = "warn"
    cur_label = (dual_ma or {}).get("trend_label_zh") or cur_trend

    if permission == "LONG_ONLY":
        plan_side = "bull"
        if cur_trend == "pullback_buy":
            action = "ENTER_LONG"
            timing_zh = f"{cur_tf_zh}回踩快线买点"
            timing_status = "ok"
        elif cur_trend == "bullish":
            action = "HOLD_LONG"
            timing_zh = f"{cur_tf_zh}多头延续 · 持多不追高"
            timing_status = "ok"
        elif cur_trend == "overextended":
            action = "WAIT"
            timing_zh = f"{cur_tf_zh}乖离过大 · 勿追高"
            timing_status = "warn"
        else:
            action = "WAIT"
            timing_zh = f"{cur_tf_zh}{cur_label} · 等待回踩快线"
            timing_status = "warn"
    elif permission == "SHORT_ONLY":
        plan_side = "bear"
        if cur_trend == "rebound_short":
            action = "ENTER_SHORT"
            timing_zh = f"{cur_tf_zh}反抽快线受阻空点"
            timing_status = "ok"
        elif cur_trend == "bearish":
            if rebound_only_short:
                action = "WAIT"
                timing_zh = f"{htf_tf_zh}反抽中 · 仅等{cur_tf_zh}反抽受阻空"
                timing_status = "warn"
            else:
                action = "HOLD_SHORT"
                timing_zh = f"{cur_tf_zh}空头延续 · 持空不追跌"
                timing_status = "ok"
        elif cur_trend == "oversold":
            action = "WAIT"
            timing_zh = f"{cur_tf_zh}空头超跌 · 勿追空"
            timing_status = "warn"
        else:
            action = "WAIT"
            timing_zh = f"{cur_tf_zh}{cur_label} · 等待反抽受阻"
            timing_status = "warn"
    elif permission == "BOTH_SMALL":
        if cur_trend == "pullback_buy":
            plan_side = "bull"
            action = "ENTER_LONG"
            timing_zh = f"{cur_tf_zh}回踩快线（轻仓试多）"
            timing_status = "ok"
        elif cur_trend == "rebound_short":
            plan_side = "bear"
            action = "ENTER_SHORT"
            timing_zh = f"{cur_tf_zh}反抽快线（轻仓试空）"
            timing_status = "ok"
        else:
            plan_side = None
            action = "WAIT"
            timing_zh = f"{cur_tf_zh}{cur_label} · 观望等突破"
            timing_status = "block"
    else:
        plan_side = None
        action = "WAIT"
        timing_zh = "暴跌熔断 · 禁止接多" if crash_lock else f"{htf_tf_zh}无明确方向 · 空仓等待"
        timing_status = "block"

    # Layer 3: 风控闸门 (仅评估被允许并选中的计划)
    sel_plan = None
    if plan_side and plans:
        sel_plan = plans.get("bull_plan" if plan_side == "bull" else "bear_plan")
    if sel_plan:
        rg = sel_plan.get("risk_gate") or {}
        risk_gate = str(rg.get("verdict") or "GO")
        rg_reason_zh = str(rg.get("summary_zh") or "风控合格")
        rg_reason_en = str(rg.get("summary_en") or "Risk checks passed")
        rg_blocked_enter = False
        if action in ("ENTER_LONG", "ENTER_SHORT") and risk_gate == "NO_GO":
            action = "WAIT"
            rg_blocked_enter = True
    else:
        risk_gate = "NO_GO"
        rg_reason_zh = "当前无允许执行方向"
        rg_reason_en = "No permitted trade direction"
        rg_blocked_enter = False

    # Layer 4: 仓位系数 (base × BOTH_SMALL × 日线 MA200 宏观过滤)
    base_mult = 1.0 if risk_gate == "GO" else (0.5 if risk_gate == "GO_SMALLER" else 0.0)
    mult = base_mult
    if permission == "BOTH_SMALL":
        mult *= 0.5

    last_price = float(candles[-1]["close"]) if candles else 0.0
    macro_adverse = False
    if daily_ma200 and daily_ma200 > 0 and last_price > 0 and plan_side:
        if plan_side == "bull" and last_price < daily_ma200:
            macro_adverse = True
            mult *= 0.5
            macro_note_zh = f"逆宏观：现价低于日线 MA200 ({daily_ma200:,.2f}) → 仓位×0.5"
        elif plan_side == "bear" and last_price > daily_ma200:
            macro_adverse = True
            mult *= 0.5
            macro_note_zh = f"逆宏观：现价高于日线 MA200 ({daily_ma200:,.2f}) → 仓位×0.5"
        else:
            macro_note_zh = f"顺宏观：与日线 MA200 ({daily_ma200:,.2f}) 同向 → 仓位×1.0"
    elif daily_ma200 and daily_ma200 > 0:
        macro_note_zh = f"日线 MA200 ({daily_ma200:,.2f}) · 无入场方向"
    else:
        macro_note_zh = "日线 MA200 样本不足 → 仓位×1.0"

    preview_size_mult = round(mult, 2)
    size_mult = 0.0 if action == "WAIT" else preview_size_mult

    stop_dist_pct = 0.0
    if sel_plan:
        em = (float(sel_plan.get("entry_low") or 0) + float(sel_plan.get("entry_high") or 0)) / 2.0
        sl = float(sel_plan.get("stop_loss") or 0)
        if em > 0 and sl > 0:
            stop_dist_pct = round(max(0.8, min(25.0, abs(em - sl) / em * 100.0)), 2)
    risk_parity_pct = (
        0.0
        if size_mult <= 0 or stop_dist_pct <= 0
        else round(min(25.0, (1.5 / max(stop_dist_pct / 100.0, 0.015)) * size_mult), 1)
    )

    # Layer 5: 置信度 (仅展示与排序，不改方向)
    confidence = int((buy_advice or {}).get("confidence") or 50)

    # 统一唯一结论 headline_zh & 最关键原因 reason_zh
    if crash_lock:
        headline_zh = "暴跌熔断·禁止接多"
        headline_en = "Crash Lock · No Longs"
        reason_zh = "触发剧烈急跌熔断保护，禁止一切左侧接多"
        reason_en = "Crash breaker active; long entries disabled"
    elif action == "ENTER_LONG":
        headline_zh = f"做多入场：{htf_tf_zh}偏多 + {cur_tf_zh}回踩快线（仓位×{size_mult:g}）"
        headline_en = f"ENTER LONG · {htf_tf_zh} bull + {cur_tf_zh} pullback (×{size_mult:g})"
        reason_zh = rg_reason_zh if risk_gate != "GO" else timing_zh
        reason_en = rg_reason_en if risk_gate != "GO" else f"{interval.upper()} pullback to fast MA"
    elif action == "ENTER_SHORT":
        headline_zh = f"做空入场：{htf_tf_zh}偏空 + {cur_tf_zh}反抽受阻（仓位×{size_mult:g}）"
        headline_en = f"ENTER SHORT · {htf_tf_zh} bear + {cur_tf_zh} rebound (×{size_mult:g})"
        reason_zh = rg_reason_zh if risk_gate != "GO" else timing_zh
        reason_en = rg_reason_en if risk_gate != "GO" else f"{interval.upper()} short at fast MA"
    elif action == "HOLD_LONG":
        headline_zh = f"持多观望：{htf_tf_zh}偏多，{cur_tf_zh}已展开不追高、等回踩"
        headline_en = f"HOLD LONG · Wait {interval.upper()} pullback"
        reason_zh = rg_reason_zh if risk_gate != "GO" else timing_zh
        reason_en = rg_reason_en if risk_gate != "GO" else "Trend active; do not chase highs"
    elif action == "HOLD_SHORT":
        headline_zh = f"持空观望：{htf_tf_zh}偏空，{cur_tf_zh}已展开不追空、等反抽"
        headline_en = f"HOLD SHORT · Wait {interval.upper()} rebound"
        reason_zh = rg_reason_zh if risk_gate != "GO" else timing_zh
        reason_en = rg_reason_en if risk_gate != "GO" else "Downtrend active; do not chase lows"
    else:
        if permission == "SHORT_ONLY":
            if rebound_only_short:
                headline_zh = f"观望：{htf_tf_zh}空头反抽中，只等{cur_tf_zh}反抽受阻再做空，不做多"
                headline_en = f"WAIT · {htf_tf.upper()} rebound, short-only on {interval.upper()} rejection"
            else:
                headline_zh = f"观望：{htf_tf_zh}空头排列，只等{cur_tf_zh}反抽快线做空，不做多"
                headline_en = f"WAIT · {htf_tf.upper()} bear, wait {interval.upper()} rebound to short"
        elif permission == "LONG_ONLY":
            headline_zh = f"观望：{htf_tf_zh}多头排列，等{cur_tf_zh}回踩快线再做多，不做空"
            headline_en = f"WAIT · {htf_tf.upper()} bull, wait {interval.upper()} pullback to long"
        else:
            headline_zh = f"观望：{htf_tf_zh}均线粘合无方向，空仓等待突破"
            headline_en = f"WAIT · {htf_tf.upper()} tangled, stay flat"
        reason_zh = rg_reason_zh if (rg_blocked_enter or risk_gate == "NO_GO") else timing_zh
        reason_en = rg_reason_en if (rg_blocked_enter or risk_gate == "NO_GO") else f"Awaiting {interval.upper()} trigger"

    plan_status = "none" if plan_side is None else ("active" if action != "WAIT" else "preview")

    trace = [
        {
            "step": "熔断",
            "tf": interval.upper(),
            "tf_zh": cur_tf_zh,
            "status": "block" if crash_lock else "ok",
            "result": "触发暴跌熔断·禁止接多" if crash_lock else "未触发",
        },
        {
            "step": "方向权限",
            "tf": htf_tf.upper(),
            "tf_zh": htf_tf_zh,
            "status": "block" if permission == "NONE" else ("warn" if (rebound_only_short or permission == "BOTH_SMALL") else "ok"),
            "result": perm_zh,
        },
        {
            "step": "本周期时机",
            "tf": interval.upper(),
            "tf_zh": cur_tf_zh,
            "status": timing_status,
            "result": timing_zh,
        },
        {
            "step": "风控闸门",
            "tf": interval.upper(),
            "tf_zh": cur_tf_zh,
            "status": "ok" if risk_gate == "GO" else ("warn" if risk_gate == "GO_SMALLER" else "block"),
            "result": f"{'可做' if risk_gate == 'GO' else ('轻仓' if risk_gate == 'GO_SMALLER' else '别追')} · {rg_reason_zh}",
        },
        {
            "step": "宏观仓位",
            "tf": "1D",
            "tf_zh": "日线",
            "status": "warn" if macro_adverse else "ok",
            "result": macro_note_zh,
        },
    ]

    return {
        "permission": permission,
        "action": action,
        "plan_side": plan_side,
        "plan_status": plan_status,
        "risk_gate": risk_gate,
        "size_mult": size_mult,
        "preview_size_mult": preview_size_mult,
        "risk_parity_pct": risk_parity_pct,
        "stop_dist_pct": stop_dist_pct,
        "confidence": confidence,
        "bull_pct": int(bull_pct),
        "daily_ma200": round(daily_ma200, 4) if (daily_ma200 and daily_ma200 > 0) else 0.0,
        "macro_adverse": macro_adverse,
        "rebound_only_short": rebound_only_short,
        "headline_zh": headline_zh,
        "headline_en": headline_en,
        "reason_zh": reason_zh,
        "reason_en": reason_en,
        "trace": trace,
    }


def analyze_structure(
    candles: List[Dict[str, Any]],
    ma_type: str = "ema",
    ma_fast: int = 20,
    ma_slow: int = 60,
    market: str = "crypto",
    interval: str = "1h",
) -> Dict[str, Any]:
    if len(candles) < 10:
        return {
            "fractals": [],
            "strokes": [],
            "segments": [],
            "centers": [],
            "signals": [],
            "macd": [],
            "absorption": [],
            "fvg_zones": [],
            "dual_ma": compute_dual_ma(candles, ma_type, ma_fast, ma_slow),
            "bull_band": compute_bull_band(candles, 20),
            "vwap": compute_vwap(candles, interval),
            "buy_advice": None,
            "options_advice": None,
            "bias": {
                "bull_pct": 50,
                "bear_pct": 50,
                "factors": [
                    {"key": "center_pos", "label": "中枢位置", "label_en": "Center Pos", "score": 0},
                    {"key": "segment_dir", "label": "线段方向", "label_en": "Segment Dir", "score": 0},
                    {"key": "latest_stroke", "label": "最近笔", "label_en": "Last Stroke", "score": 0},
                    {"key": "macd_momentum", "label": "MACD动量", "label_en": "MACD Mom", "score": 0},
                ],
            },
            "overview": {
                "stroke_count": 0,
                "segment_count": 0,
                "center_count": 0,
                "zg": 0,
                "zd": 0,
                "summary_zh": "样本数据不足，等待更多 K 线加载。",
                "summary_en": "Insufficient candles for structural analysis.",
            },
            "plans": None,
            "timeframe_profile": get_timeframe_profile(interval),
            "similar_samples": {"count": 0, "up_pct": 33, "flat_pct": 34, "down_pct": 33, "horizon": 12},
            "direction_scorecard": None,
            "ma_backtest": None,
            "decision": None,
        }

    macd = compute_macd(candles)
    dual_ma = compute_dual_ma(candles, ma_type, ma_fast, ma_slow)
    merged = _merge_containment(candles)
    fractals = _detect_fractals(merged)
    strokes = _build_strokes(fractals, candles)
    segments = _build_segments(strokes)
    centers = _build_centers(strokes)
    signals = _detect_signals(strokes, macd)

    last_price = candles[-1]["close"]
    last_center = centers[-1] if centers else None
    last_seg = segments[-1] if segments else None
    last_stroke = strokes[-1] if strokes else None
    last_macd = macd[-1] if macd else {"dif": 0, "dea": 0, "hist": 0}

    # 4因子打分 (-30 ~ +30)
    center_score = 0
    if last_center:
        mid = (last_center["zg"] + last_center["zd"]) / 2.0
        half = max((last_center["zg"] - last_center["zd"]) / 2.0, mid * 0.005)
        raw_pos = (last_price - mid) / half * 18.0
        center_score = int(max(-30, min(30, round(raw_pos))))

    seg_score = 16 if (last_seg and last_seg["direction"] == "up") else (-16 if last_seg else 0)
    stroke_score = 14 if (last_stroke and last_stroke["direction"] == "up") else (-14 if last_stroke else 0)

    hist_norm = (last_macd["hist"] / (last_price or 1.0)) * 4000.0
    macd_score = int(max(-30, min(30, round(hist_norm))))

    total_score = center_score + seg_score + stroke_score + macd_score
    bull_pct = int(max(15, min(85, round(50 + total_score * 0.32))))
    bear_pct = 100 - bull_pct

    if last_center:
        if last_price > last_center["zg"]:
            sum_zh = "价格运行于中枢上沿上方，关注次级别离开后的回踩确认。"
            sum_en = "Price above center ZG; watch for pullback confirmation."
        elif last_price < last_center["zd"]:
            sum_zh = "价格跌破中枢下沿，关注次级别反抽是否形成三卖。"
            sum_en = "Price below center ZD; watch for weak rebound resistance."
        else:
            sum_zh = "观察中枢震荡与次级别离开后的回试。"
            sum_en = "Consolidating inside center; watch breakout and retest."
    else:
        sum_zh = "暂未形成完整三笔重叠中枢，跟踪当前笔延续力度。"
        sum_en = "No complete 3-stroke center yet; tracking current stroke momentum."

    plans = _build_trade_plans(candles, centers, strokes, dual_ma, interval=interval)
    similar = _compute_similar_samples(candles)
    buy_advice = _build_buy_advice(candles, dual_ma, bull_pct, last_center, signals, plans, interval=interval)
    if buy_advice and buy_advice.get("crash_lock"):
        apply_htf_to_risk_gates(plans, None, last_price, dual_ma, crash_lock=True)
    options_advice = _build_options_advice(candles, dual_ma, market=market, interval=interval)
    fibonacci = compute_fibonacci_confluence(candles, dual_ma, interval=interval)
    regime = detect_consolidation_regime(candles, dual_ma, market=market)
    vwap = compute_vwap(candles, interval)
    absorption = detect_absorption_signals(candles)
    fvg_zones = detect_fvg_zones(candles)
    direction_scorecard = compute_direction_scorecard(
        candles,
        ma_type=ma_type,
        ma_fast=ma_fast,
        ma_slow=ma_slow,
        horizon=12,
        precomputed_macd=macd,
    )
    ma_backtest = compute_ma_backtest(
        candles,
        ma_type=ma_type,
        ma_fast=ma_fast,
        ma_slow=ma_slow,
        interval=interval,
        market=market,
        target_years=5,
    )

    return {
        "fractals": [{"index": f["index"], "time": f["time"], "price": round(f["price"], 4), "type": f["type"]} for f in fractals],
        "strokes": strokes,
        "segments": segments,
        "centers": centers,
        "signals": signals,
        "absorption": absorption,
        "fvg_zones": fvg_zones,
        "macd": macd,
        "dual_ma": dual_ma,
        "bull_band": compute_bull_band(candles, 20),
        "vwap": vwap,
        "fibonacci": fibonacci,
        "regime": regime,
        "buy_advice": buy_advice,
        "options_advice": options_advice,
        "bias": {
            "bull_pct": bull_pct,
            "bear_pct": bear_pct,
            "factors": [
                {"key": "center_pos", "label": "中枢位置", "label_en": "Center Pos", "score": center_score},
                {"key": "segment_dir", "label": "线段方向", "label_en": "Segment Dir", "score": seg_score},
                {"key": "latest_stroke", "label": "最近笔", "label_en": "Last Stroke", "score": stroke_score},
                {"key": "macd_momentum", "label": "MACD动量", "label_en": "MACD Mom", "score": macd_score},
            ],
        },
        "overview": {
            "stroke_count": len(strokes),
            "segment_count": len(segments),
            "center_count": len(centers),
            "zg": last_center["zg"] if last_center else 0,
            "zd": last_center["zd"] if last_center else 0,
            "summary_zh": sum_zh,
            "summary_en": sum_en,
        },
        "plans": plans,
        "timeframe_profile": get_timeframe_profile(interval),
        "similar_samples": similar,
        "direction_scorecard": direction_scorecard,
        "ma_backtest": ma_backtest,
        "decision": build_unified_decision(
            candles=candles,
            interval=interval,
            dual_ma=dual_ma,
            htf_lock=None,
            plans=plans,
            buy_advice=buy_advice,
            bull_pct=bull_pct,
            daily_ma200=None,
        ),
    }
