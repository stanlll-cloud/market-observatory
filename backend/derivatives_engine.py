"""
derivatives_engine.py — 币安合约仓位流 & 挤空透视引擎
直连 Binance USD-M Futures 公开接口：
- 持仓量历史：/futures/data/openInterestHist (每根 K 线对比价格方向×OI 方向，识别挤空/新多/新空/多平)
- 资金费率：/fapi/v1/fundingRate + /fapi/v1/premiumIndex (识别由负转正/由正转负/拥挤)
- 多空比：/futures/data/topLongShortPositionRatio + /futures/data/globalLongShortAccountRatio
- 实时强平推送：wss://fstream.binance.com/ws/!forceOrder@arr (后台内存滚动聚合 15m/1h/4h/24h)
"""

import asyncio
import json
import time
from collections import deque
from typing import Any, Deque, Dict, List, Optional, Tuple

from market_data import _get_client, cache, normalize_crypto_symbol

FAPI_BASE = "https://fapi.binance.com"
FORCE_ORDER_WS_URL = "wss://fstream.binance.com/ws/!forceOrder@arr"

PERIOD_MAP = {
    "1m": "5m",
    "5m": "5m",
    "15m": "15m",
    "30m": "30m",
    "1h": "1h",
    "4h": "4h",
    "1d": "1d",
    "1w": "1d",
}

PERIOD_SEC = {
    "5m": 300,
    "15m": 900,
    "30m": 1800,
    "1h": 3600,
    "4h": 14400,
    "1d": 86400,
}

# symbol -> deque of (ts_sec, side ['short'|'long'], price, usd)
_liq_events: Dict[str, Deque[Tuple[float, str, float, float]]] = {}
_ws_task: Optional[asyncio.Task] = None
_ws_stop = False
_ws_connected = False
_ws_started_ts = 0.0
_ws_total_events = 0
_MAX_EVENTS_PER_SYM = 600
_RETENTION_SEC = 86400.0


def _prune_symbol_events(dq: Deque[Tuple[float, str, float, float]], now_ts: float) -> None:
    cutoff = now_ts - _RETENTION_SEC
    while dq and dq[0][0] < cutoff:
        dq.popleft()


def _record_force_order(payload: Dict[str, Any]) -> None:
    global _ws_total_events
    order = payload.get("o")
    if not isinstance(order, dict):
        return
    sym = str(order.get("s") or "").upper()
    if not sym:
        return
    # Binance forceOrder semantics:
    # S == "BUY"  => forced buy to close a SHORT position (空单被强平)
    # S == "SELL" => forced sell to close a LONG position  (多单被强平)
    raw_side = str(order.get("S") or "").upper()
    if raw_side == "BUY":
        side = "short"
    elif raw_side == "SELL":
        side = "long"
    else:
        return

    try:
        px = float(order.get("ap") or 0.0) or float(order.get("p") or 0.0)
        qty = float(order.get("z") or 0.0) or float(order.get("q") or 0.0)
        usd = px * qty
        ts_ms = float(order.get("T") or payload.get("E") or (time.time() * 1000.0))
        ts_sec = ts_ms / 1000.0
    except (TypeError, ValueError):
        return

    if usd <= 0 or px <= 0:
        return

    now_ts = time.time()
    dq = _liq_events.get(sym)
    if dq is None:
        dq = deque(maxlen=_MAX_EVENTS_PER_SYM)
        _liq_events[sym] = dq
    dq.append((ts_sec, side, px, usd))
    _prune_symbol_events(dq, now_ts)
    _ws_total_events += 1


async def _force_order_ws_worker() -> None:
    global _ws_connected, _ws_stop
    try:
        import websockets  # type: ignore
    except ImportError:
        _ws_connected = False
        return

    backoff = 2.0
    while not _ws_stop:
        try:
            async with websockets.connect(
                FORCE_ORDER_WS_URL,
                ping_interval=20,
                ping_timeout=20,
                close_timeout=5,
                max_queue=256,
            ) as ws:
                _ws_connected = True
                backoff = 2.0
                async for raw in ws:
                    if _ws_stop:
                        break
                    try:
                        data = json.loads(raw)
                        if isinstance(data, dict):
                            _record_force_order(data)
                        elif isinstance(data, list):
                            for item in data:
                                if isinstance(item, dict):
                                    _record_force_order(item)
                    except Exception:
                        continue
        except asyncio.CancelledError:
            break
        except Exception:
            _ws_connected = False
            if _ws_stop:
                break
            await asyncio.sleep(backoff)
            backoff = min(15.0, backoff * 1.8)
    _ws_connected = False


def start_force_order_loop() -> None:
    global _ws_task, _ws_stop, _ws_started_ts
    if _ws_task and not _ws_task.done():
        return
    _ws_stop = False
    _ws_started_ts = time.time()
    _ws_task = asyncio.create_task(_force_order_ws_worker())


async def stop_force_order_loop() -> None:
    global _ws_task, _ws_stop, _ws_connected
    _ws_stop = True
    _ws_connected = False
    if _ws_task and not _ws_task.done():
        _ws_task.cancel()
        try:
            await _ws_task
        except (asyncio.CancelledError, Exception):
            pass
    _ws_task = None


def get_symbol_liquidations(symbol: str) -> Dict[str, Any]:
    sym = normalize_crypto_symbol(symbol)
    now_ts = time.time()
    dq = _liq_events.get(sym)
    if dq is not None:
        _prune_symbol_events(dq, now_ts)
    events = list(dq) if dq else []

    windows = (
        ("15m", 900.0),
        ("1h", 3600.0),
        ("4h", 14400.0),
        ("24h", 86400.0),
    )
    buckets: Dict[str, Dict[str, Any]] = {}
    for label, span in windows:
        cutoff = now_ts - span
        s_usd = 0.0
        l_usd = 0.0
        s_cnt = 0
        l_cnt = 0
        for ts_s, side, _px, usd in events:
            if ts_s < cutoff:
                continue
            if side == "short":
                s_usd += usd
                s_cnt += 1
            else:
                l_usd += usd
                l_cnt += 1
        buckets[label] = {
            "short_usd": round(s_usd, 0),
            "long_usd": round(l_usd, 0),
            "short_count": s_cnt,
            "long_count": l_cnt,
        }

    recent = [
        {
            "time": int(ts_s),
            "side": side,
            "price": round(px, 4 if px < 10 else 2),
            "usd": round(usd, 0),
        }
        for ts_s, side, px, usd in events[-8:][::-1]
    ]

    return {
        "ws_connected": _ws_connected,
        "uptime_sec": int(max(0.0, now_ts - _ws_started_ts)) if _ws_started_ts else 0,
        "total_stream_events": _ws_total_events,
        "buckets": buckets,
        "recent": recent,
    }


def _aggregate_events_by_bar(symbol: str, bar_times: List[int], step_sec: int) -> Dict[int, Dict[str, float]]:
    sym = normalize_crypto_symbol(symbol)
    dq = _liq_events.get(sym)
    out: Dict[int, Dict[str, float]] = {}
    if not dq or not bar_times:
        return out
    first_t = bar_times[0]
    last_t = bar_times[-1] + step_sec
    for ts_s, side, _px, usd in dq:
        if ts_s < first_t or ts_s >= last_t:
            continue
        bucket_ts = int(first_t + ((int(ts_s) - first_t) // step_sec) * step_sec)
        rec = out.get(bucket_ts)
        if rec is None:
            rec = {"short": 0.0, "long": 0.0}
            out[bucket_ts] = rec
        rec[side] += usd
    return out


async def _get_json_safe(url: str, params: Dict[str, Any]) -> Any:
    client = _get_client()
    resp = await client.get(url, params=params)
    resp.raise_for_status()
    return resp.json()


def _pct_chg(curr: float, prev: float) -> float:
    if not prev:
        return 0.0
    return (curr - prev) / prev * 100.0


def _classify_quadrant(px_chg: float, oi_chg: float, deadband: float = 0.25) -> str:
    if px_chg > deadband and oi_chg < -deadband:
        return "short_covering"
    if px_chg > deadband and oi_chg > deadband:
        return "new_longs"
    if px_chg < -deadband and oi_chg > deadband:
        return "new_shorts"
    if px_chg < -deadband and oi_chg < -deadband:
        return "long_liq"
    return "neutral"


def _fmt_usd(v: float) -> str:
    if v >= 1e9:
        return f"${v / 1e9:.2f}B"
    if v >= 1e6:
        return f"${v / 1e6:.1f}M"
    if v >= 1e3:
        return f"${v / 1e3:.0f}K"
    return f"${v:.0f}"


async def fetch_derivatives_flow(
    symbol: str,
    interval: str = "1h",
    force: bool = False,
) -> Dict[str, Any]:
    sym = normalize_crypto_symbol(symbol)
    period = PERIOD_MAP.get((interval or "1h").lower().strip(), "1h")
    ckey = f"deriv:{sym}:{period}"
    if not force:
        hit = cache.get(ckey, ttl_override=20)
        if hit is not None:
            # Always attach fresh real-time WS liquidation snapshot
            merged = dict(hit)
            merged["liquidations"] = get_symbol_liquidations(sym)
            return merged

    results = await asyncio.gather(
        _get_json_safe(
            f"{FAPI_BASE}/futures/data/openInterestHist",
            {"symbol": sym, "period": period, "limit": "60"},
        ),
        _get_json_safe(
            f"{FAPI_BASE}/fapi/v1/fundingRate",
            {"symbol": sym, "limit": "8"},
        ),
        _get_json_safe(
            f"{FAPI_BASE}/fapi/v1/premiumIndex",
            {"symbol": sym},
        ),
        _get_json_safe(
            f"{FAPI_BASE}/futures/data/topLongShortPositionRatio",
            {"symbol": sym, "period": period, "limit": "12"},
        ),
        _get_json_safe(
            f"{FAPI_BASE}/futures/data/globalLongShortAccountRatio",
            {"symbol": sym, "period": period, "limit": "12"},
        ),
        return_exceptions=True,
    )

    oi_raw, fund_raw, prem_raw, top_ls_raw, glob_ls_raw = results
    oi_rows = oi_raw if isinstance(oi_raw, list) else []
    fund_rows = fund_raw if isinstance(fund_raw, list) else []
    prem = prem_raw if isinstance(prem_raw, dict) else {}
    top_ls_rows = top_ls_raw if isinstance(top_ls_raw, list) else []
    glob_ls_rows = glob_ls_raw if isinstance(glob_ls_raw, list) else []

    if not oi_rows and not fund_rows and not prem:
        return {
            "supported": False,
            "symbol": sym,
            "interval": interval,
            "period": period,
            "reason_zh": f"币安合约暂不支持 {sym} 持仓/费率接口",
            "reason_en": f"Binance Futures data unavailable for {sym}",
            "liquidations": get_symbol_liquidations(sym),
        }

    # 1. OI History & Price-vs-OI quadrant per bar
    parsed_oi: List[Dict[str, Any]] = []
    for row in oi_rows:
        try:
            coins = float(row.get("sumOpenInterest") or 0.0)
            usd = float(row.get("sumOpenInterestValue") or 0.0)
            ts_sec = int(float(row.get("timestamp") or 0) // 1000)
            px = (usd / coins) if coins > 0 else 0.0
            if ts_sec > 0 and usd > 0:
                parsed_oi.append({"time": ts_sec, "oi_usd": usd, "oi_coins": coins, "price": px})
        except (TypeError, ValueError):
            continue

    step_sec = PERIOD_SEC.get(period, 3600)
    bar_liq_map = _aggregate_events_by_bar(sym, [x["time"] for x in parsed_oi], step_sec)

    oi_series: List[Dict[str, Any]] = []
    for idx, pt in enumerate(parsed_oi):
        if idx > 0:
            prev = parsed_oi[idx - 1]
            oi_d = _pct_chg(pt["oi_usd"], prev["oi_usd"])
            px_d = _pct_chg(pt["price"], prev["price"])
            quad = _classify_quadrant(px_d, oi_d, deadband=0.12)
        else:
            oi_d = 0.0
            px_d = 0.0
            quad = "neutral"
        b_liq = bar_liq_map.get(pt["time"], {})
        oi_series.append({
            "time": pt["time"],
            "oi_usd": round(pt["oi_usd"], 0),
            "oi_coins": round(pt["oi_coins"], 2),
            "price": round(pt["price"], 4 if pt["price"] < 10 else 2),
            "oi_delta_pct": round(oi_d, 2),
            "px_delta_pct": round(px_d, 2),
            "quadrant": quad,
            "short_liq_usd": round(b_liq.get("short", 0.0), 0),
            "long_liq_usd": round(b_liq.get("long", 0.0), 0),
        })

    oi_usd = oi_series[-1]["oi_usd"] if oi_series else 0.0
    oi_coins = oi_series[-1]["oi_coins"] if oi_series else 0.0
    oi_chg_1 = oi_series[-1]["oi_delta_pct"] if oi_series else 0.0
    px_chg_1 = oi_series[-1]["px_delta_pct"] if oi_series else 0.0
    if len(parsed_oi) >= 5:
        oi_chg_4 = round(_pct_chg(parsed_oi[-1]["oi_usd"], parsed_oi[-5]["oi_usd"]), 2)
        px_chg_4 = round(_pct_chg(parsed_oi[-1]["price"], parsed_oi[-5]["price"]), 2)
    else:
        oi_chg_4 = oi_chg_1
        px_chg_4 = px_chg_1
    if len(parsed_oi) >= 25:
        oi_chg_24 = round(_pct_chg(parsed_oi[-1]["oi_usd"], parsed_oi[-25]["oi_usd"]), 2)
    elif len(parsed_oi) >= 2:
        oi_chg_24 = round(_pct_chg(parsed_oi[-1]["oi_usd"], parsed_oi[0]["oi_usd"]), 2)
    else:
        oi_chg_24 = 0.0

    oi_regime = _classify_quadrant(px_chg_4, oi_chg_4, deadband=0.25)
    oi_labels = {
        "short_covering": ("🔥 空单平仓 / 挤空", "Short Covering / Squeeze"),
        "new_longs": ("🚀 新多单进场建仓", "New Longs Entering"),
        "new_shorts": ("🔻 新空单加仓施压", "New Shorts Building"),
        "long_liq": ("⚠️ 多单止损去杠杆", "Long Liquidation / Exit"),
        "neutral": ("⚖️ 存量震荡博弈", "Neutral / Range"),
    }
    oi_label_zh, oi_label_en = oi_labels[oi_regime]

    # 2. Funding Rate History + Live Flip Detection
    fund_hist: List[Dict[str, Any]] = []
    for row in fund_rows:
        try:
            r_pct = float(row.get("fundingRate") or 0.0) * 100.0
            ts_sec = int(float(row.get("fundingTime") or 0) // 1000)
            fund_hist.append({"time": ts_sec, "rate_pct": round(r_pct, 4)})
        except (TypeError, ValueError):
            continue

    live_rate_pct = fund_hist[-1]["rate_pct"] if fund_hist else 0.0
    next_fund_ts = 0
    try:
        if prem.get("lastFundingRate") is not None:
            live_rate_pct = round(float(prem["lastFundingRate"]) * 100.0, 4)
        if prem.get("nextFundingTime") is not None:
            next_fund_ts = int(float(prem["nextFundingTime"]) // 1000)
    except (TypeError, ValueError):
        pass

    prev_rates = [x["rate_pct"] for x in fund_hist[-3:-1]] if len(fund_hist) >= 3 else [x["rate_pct"] for x in fund_hist[:-1]]
    if live_rate_pct > 0 and any(r < 0 for r in prev_rates):
        fund_state = "flip_positive"
        fund_label_zh, fund_label_en = "由负转正 · 空头拥挤缓解", "Flipped Positive"
    elif live_rate_pct < 0 and any(r > 0 for r in prev_rates):
        fund_state = "flip_negative"
        fund_label_zh, fund_label_en = "由正转负 · 空头开始聚集", "Flipped Negative"
    elif live_rate_pct <= -0.01:
        fund_state = "crowded_short"
        fund_label_zh, fund_label_en = "负费率偏深 · 空头拥挤", "Crowded Shorts"
    elif live_rate_pct >= 0.03:
        fund_state = "crowded_long"
        fund_label_zh, fund_label_en = "正费率偏高 · 多头偏热", "Crowded Longs"
    else:
        fund_state = "normal"
        fund_label_zh, fund_label_en = "费率中性正常", "Neutral Funding"

    # 3. Top-Trader & Global Long/Short Ratio
    def _parse_ls(rows: List[Dict[str, Any]]) -> Tuple[float, float, float, float]:
        if not rows:
            return 50.0, 50.0, 1.0, 0.0
        last = rows[-1]
        ref = rows[-5] if len(rows) >= 5 else rows[0]
        try:
            l_pct = float(last.get("longAccount") or 0.5) * 100.0
            s_pct = float(last.get("shortAccount") or (1.0 - l_pct / 100.0)) * 100.0
            ratio = float(last.get("longShortRatio") or 1.0)
            ref_s_pct = float(ref.get("shortAccount") or (1.0 - float(ref.get("longAccount") or 0.5))) * 100.0
            return round(l_pct, 1), round(s_pct, 1), round(ratio, 2), round(s_pct - ref_s_pct, 2)
        except (TypeError, ValueError):
            return 50.0, 50.0, 1.0, 0.0

    top_l, top_s, top_ratio, top_s_delta = _parse_ls(top_ls_rows)
    glob_l, glob_s, glob_ratio, _ = _parse_ls(glob_ls_rows)

    if top_s_delta <= -1.5:
        ls_state = "shorts_exiting"
        ls_label_zh, ls_label_en = "空头占比快降 · 空单离场", "Shorts Exiting"
    elif top_s_delta >= 1.5:
        ls_state = "shorts_building"
        ls_label_zh, ls_label_en = "空头占比攀升 · 空头增仓", "Shorts Building"
    else:
        ls_state = "stable"
        ls_label_zh, ls_label_en = "多空占比平稳", "Balanced L/S"

    liqs = get_symbol_liquidations(sym)
    b1h = liqs["buckets"]["1h"]

    # 4. Combined Headline Verdict
    bullets_zh: List[str] = [
        f"4K 价格 {px_chg_4:+.2f}% / OI {oi_chg_4:+.2f}% → {oi_label_zh}",
        f"费率 {live_rate_pct:+.4f}%（{fund_label_zh}）",
        f"大户空头占比 {top_s:.1f}%（4K 变化 {top_s_delta:+.2f}pp）",
    ]
    bullets_en: List[str] = [
        f"4-bar Px {px_chg_4:+.2f}% / OI {oi_chg_4:+.2f}% -> {oi_label_en}",
        f"Funding {live_rate_pct:+.4f}% ({fund_label_en})",
        f"Top short share {top_s:.1f}% ({top_s_delta:+.2f}pp)",
    ]
    if b1h["short_usd"] > 0 or b1h["long_usd"] > 0:
        bullets_zh.append(f"近1H强平：空单 {_fmt_usd(b1h['short_usd'])} / 多单 {_fmt_usd(b1h['long_usd'])}")
        bullets_en.append(f"1H Liq: Shorts {_fmt_usd(b1h['short_usd'])} / Longs {_fmt_usd(b1h['long_usd'])}")

    squeeze_score = 0
    if oi_regime == "short_covering":
        squeeze_score += 2
    if fund_state == "flip_positive":
        squeeze_score += 1
    if ls_state == "shorts_exiting":
        squeeze_score += 1
    if b1h["short_usd"] > b1h["long_usd"] * 1.5 and b1h["short_usd"] >= 50000:
        squeeze_score += 1

    if squeeze_score >= 2:
        verdict_kind = "short_squeeze"
        verdict_zh = "空单平仓/挤空信号明显（谨慎追多，防空头回补后回落）"
        verdict_en = "Short-covering / squeeze active (avoid chasing)"
    elif oi_regime == "new_longs":
        verdict_kind = "new_longs"
        verdict_zh = "新多单持续进场（价量仓同步配合）"
        verdict_en = "Fresh longs entering with price"
    elif oi_regime == "new_shorts":
        verdict_kind = "new_shorts"
        verdict_zh = "新空单主动增仓（空头资金在加码施压）"
        verdict_en = "Fresh shorts building pressure"
    elif oi_regime == "long_liq":
        verdict_kind = "long_liq"
        verdict_zh = "多单止损去杠杆（抛压源自多头出清）"
        verdict_en = "Longs liquidating / de-leveraging"
    else:
        verdict_kind = "neutral"
        verdict_zh = "仓位流偏中性（暂未出现显著挤空或单边加仓）"
        verdict_en = "Positioning flow neutral"

    out = {
        "supported": True,
        "symbol": sym,
        "interval": interval,
        "period": period,
        "verdict_kind": verdict_kind,
        "verdict_zh": verdict_zh,
        "verdict_en": verdict_en,
        "bullets_zh": bullets_zh,
        "bullets_en": bullets_en,
        "oi": {
            "oi_usd": round(oi_usd, 0),
            "oi_coins": round(oi_coins, 2),
            "oi_chg_1_pct": oi_chg_1,
            "oi_chg_4_pct": oi_chg_4,
            "oi_chg_24_pct": oi_chg_24,
            "px_chg_1_pct": px_chg_1,
            "px_chg_4_pct": px_chg_4,
            "regime": oi_regime,
            "label_zh": oi_label_zh,
            "label_en": oi_label_en,
            "series": oi_series,
        },
        "funding": {
            "current_rate_pct": live_rate_pct,
            "next_funding_time": next_fund_ts,
            "state": fund_state,
            "label_zh": fund_label_zh,
            "label_en": fund_label_en,
            "history": fund_hist,
        },
        "long_short": {
            "top_long_pct": top_l,
            "top_short_pct": top_s,
            "top_ratio": top_ratio,
            "top_short_delta_pct": top_s_delta,
            "global_long_pct": glob_l,
            "global_short_pct": glob_s,
            "global_ratio": glob_ratio,
            "state": ls_state,
            "label_zh": ls_label_zh,
            "label_en": ls_label_en,
        },
        "liquidations": liqs,
        "updated_ts": int(time.time() * 1000),
    }
    cache.set(ckey, out)
    return out
