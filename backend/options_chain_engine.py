"""
options_chain_engine.py — 币安欧式期权 1:1 实时 T 型报价链 & 双均线联动排雷引擎
直连 Binance Options 公开接口 (https://eapi.binance.com，免 API Key)：
- /eapi/v1/exchangeInfo : 全部 8 标的合约元数据与到期日
- /eapi/v1/mark         : 标记价 / bidIV / markIV / askIV / Delta / Theta / Gamma / Vega
- /eapi/v1/ticker       : 买一 / 卖一 / 最新价 / 成交量 / 指数参考价
- /eapi/v1/index        : 实时标的指数价
- /eapi/v1/openInterest : 指定到期日持仓量 (USDT / 张数)

看盘台 V2 独有增强：
1. 流动性排雷：计算买卖点差率 (ask - bid) / mark，识别无卖盘/无买盘/流动性真空
2. 双均线方向锁联动：读取 4H/1D 统一决策树权限，高亮允许方向 + Delta 0.22~0.55 黄金合约
3. 真实回本点 & 日损耗：换算到期回本涨跌幅、每日 Theta 美元损耗及 T1/T2 可达性
"""

from __future__ import annotations

import asyncio
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from market_data import _get_client, cache, fetch_market_data
from structure_engine import analyze_structure, build_unified_decision, compute_dual_ma

EAPI_BASE = "https://eapi.binance.com"
PREFERRED_UNDERLYINGS = [
    "BTCUSDT",
    "ETHUSDT",
    "XAUUSDT",
    "XAGUSDT",
    "BNBUSDT",
    "SOLUSDT",
    "XRPUSDT",
    "DOGEUSDT",
]


def _f(val: Any, default: float = 0.0) -> float:
    try:
        v = float(val)
        return v if v == v else default
    except (TypeError, ValueError):
        return default


def _iv_pct(val: Any) -> Optional[float]:
    v = _f(val, -1.0)
    if v <= 0.0:
        return None
    return round(v * 100.0, 1)


def _fmt_dte_label(dte_sec: float) -> str:
    if dte_sec <= 0:
        return "即将交割"
    days = int(dte_sec // 86400)
    hours = int((dte_sec % 86400) // 3600)
    if days >= 1:
        return f"{days}天{hours}小时"
    mins = int((dte_sec % 3600) // 60)
    return f"{hours}小时{mins}分"


def _exp_code_to_date(code: str) -> str:
    if len(code) == 6 and code.isdigit():
        return f"20{code[0:2]}-{code[2:4]}-{code[4:6]}"
    return code


def _underlying_to_asset(underlying: str) -> str:
    u = underlying.upper().strip()
    if u.endswith("USDT"):
        return u[:-4]
    return u


async def _eapi_get(path: str, params: Optional[Dict[str, Any]] = None) -> Any:
    client = _get_client()
    resp = await client.get(f"{EAPI_BASE}{path}", params=params or {})
    resp.raise_for_status()
    return resp.json()


async def _get_exchange_info(force: bool = False) -> Dict[str, Any]:
    ckey = "eopt:exchangeInfo"
    if not force:
        hit = cache.get(ckey, ttl_override=180)
        if hit is not None:
            return hit
    data = await _eapi_get("/eapi/v1/exchangeInfo")
    if isinstance(data, dict) and data.get("optionSymbols"):
        cache.set(ckey, data)
    return data if isinstance(data, dict) else {"optionSymbols": []}


async def _get_mark_list(force: bool = False) -> List[Dict[str, Any]]:
    ckey = "eopt:mark"
    if not force:
        hit = cache.get(ckey, ttl_override=3)
        if hit is not None:
            return hit
    data = await _eapi_get("/eapi/v1/mark")
    if isinstance(data, list):
        cache.set(ckey, data)
        return data
    return []


async def _get_ticker_list(force: bool = False) -> List[Dict[str, Any]]:
    ckey = "eopt:ticker"
    if not force:
        hit = cache.get(ckey, ttl_override=3)
        if hit is not None:
            return hit
    data = await _eapi_get("/eapi/v1/ticker")
    if isinstance(data, list):
        cache.set(ckey, data)
        return data
    return []


async def _get_index_price(underlying: str, force: bool = False) -> float:
    ckey = f"eopt:index:{underlying}"
    if not force:
        hit = cache.get(ckey, ttl_override=3)
        if hit is not None:
            return float(hit)
    try:
        data = await _eapi_get("/eapi/v1/index", {"underlying": underlying})
        px = _f((data or {}).get("indexPrice"), 0.0)
        if px > 0:
            cache.set(ckey, px)
        return px
    except Exception:
        return 0.0


async def _get_open_interest(asset: str, expiry_code: str, force: bool = False) -> List[Dict[str, Any]]:
    ckey = f"eopt:oi:{asset}:{expiry_code}"
    if not force:
        hit = cache.get(ckey, ttl_override=15)
        if hit is not None:
            return hit
    try:
        data = await _eapi_get(
            "/eapi/v1/openInterest",
            {"underlyingAsset": asset, "expiration": expiry_code},
        )
        if isinstance(data, list):
            cache.set(ckey, data)
            return data
    except Exception:
        pass
    return []


async def _get_underlying_decision(underlying: str, interval: str = "4h") -> Optional[Dict[str, Any]]:
    iv = interval if interval in ("1h", "4h", "1d") else "4h"
    ckey = f"eopt:decision:{underlying}:{iv}"
    hit = cache.get(ckey, ttl_override=30)
    if hit is not None:
        return hit

    try:
        htf_iv = "1d" if iv in ("1h", "4h") else "1w"
        cur_res, htf_res = await asyncio.gather(
            fetch_market_data("crypto", underlying, interval=iv, limit=260),
            fetch_market_data("crypto", underlying, interval=htf_iv, limit=260),
            return_exceptions=True,
        )
        if not isinstance(cur_res, dict) or cur_res.get("error") or not cur_res.get("candles"):
            return None
        cur_candles = cur_res["candles"]
        analysis = analyze_structure(cur_candles, interval=iv, market="crypto")
        dual_ma = analysis.get("dual_ma") or {}

        htf_lock = None
        daily_ma200: Optional[float] = None
        if isinstance(htf_res, dict) and not htf_res.get("error") and htf_res.get("candles"):
            htf_candles = htf_res["candles"]
            htf_ma = compute_dual_ma(htf_candles, ma_type="ema", fast_period=20, slow_period=60)
            htf_lock = {
                "interval": htf_iv,
                "dual_ma": htf_ma,
                "trend": htf_ma.get("trend", "tangled"),
                "label_zh": htf_ma.get("label_zh", ""),
            }
            if htf_iv == "1d" and len(htf_candles) >= 200:
                daily_ma200 = sum(c["close"] for c in htf_candles[-200:]) / 200.0

        plans = analysis.get("plans") or {}
        buy_advice = analysis.get("buy_advice") or {}
        bull_pct = int(((analysis.get("bias") or {}).get("bull_pct")) or 50)
        dec = build_unified_decision(
            candles=cur_candles,
            interval=iv,
            dual_ma=dual_ma,
            htf_lock=htf_lock,
            plans=plans,
            buy_advice=buy_advice,
            bull_pct=bull_pct,
            daily_ma200=daily_ma200,
        )
        perm = dec.get("permission", "NONE")
        if perm == "LONG_ONLY":
            rec_side = "CALL"
        elif perm == "SHORT_ONLY":
            rec_side = "PUT"
        elif perm == "BOTH_SMALL":
            rec_side = "BOTH"
        else:
            rec_side = "WAIT"

        bull_p = plans.get("bull_plan") or {}
        bear_p = plans.get("bear_plan") or {}
        result = {
            "interval": iv,
            "permission": perm,
            "action": dec.get("action", "WAIT"),
            "recommended_side": rec_side,
            "headline_zh": dec.get("headline_zh", ""),
            "reason_zh": dec.get("reason_zh", ""),
            "size_mult": float(dec.get("size_mult") or 0.0),
            "confidence": int(dec.get("confidence") or 50),
            "bull_t1": _f(bull_p.get("t1"), 0.0),
            "bull_t2": _f(bull_p.get("t2"), 0.0),
            "bear_t1": _f(bear_p.get("t1"), 0.0),
            "bear_t2": _f(bear_p.get("t2"), 0.0),
        }
        cache.set(ckey, result)
        return result
    except Exception:
        return None


def _compute_max_pain(rows: List[Dict[str, Any]]) -> float:
    if not rows:
        return 0.0
    strikes = [r["strike"] for r in rows]
    best_strike = strikes[0]
    min_payout = float("inf")
    for s_test in strikes:
        payout = 0.0
        for r in rows:
            k = r["strike"]
            c_leg = r.get("call")
            p_leg = r.get("put")
            if c_leg and c_leg["oi_qty"] > 0 and s_test > k:
                payout += (s_test - k) * c_leg["oi_qty"]
            if p_leg and p_leg["oi_qty"] > 0 and k > s_test:
                payout += (k - s_test) * p_leg["oi_qty"]
        if payout < min_payout:
            min_payout = payout
            best_strike = s_test
    return best_strike


def _build_leg(
    meta: Dict[str, Any],
    mark_row: Dict[str, Any],
    tick_row: Dict[str, Any],
    oi_row: Dict[str, Any],
    spot: float,
    dte_days: float,
    decision: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    sym = meta.get("symbol", "")
    side = "CALL" if meta.get("side") == "CALL" else "PUT"
    strike = _f(meta.get("strikePrice"), 0.0)
    unit = max(_f(meta.get("unit"), 1.0), 1e-9)
    price_scale = int(meta.get("priceScale") or 2)

    bid = _f(tick_row.get("bidPrice"), 0.0)
    ask = _f(tick_row.get("askPrice"), 0.0)
    last = _f(tick_row.get("lastPrice"), 0.0)
    volume = _f(tick_row.get("volume"), 0.0)
    amount = _f(tick_row.get("amount"), 0.0)
    mark = _f(mark_row.get("markPrice"), 0.0)
    bid_iv = _iv_pct(mark_row.get("bidIV"))
    mark_iv = _iv_pct(mark_row.get("markIV"))
    ask_iv = _iv_pct(mark_row.get("askIV"))

    delta = _f(mark_row.get("delta"), 0.0)
    theta = _f(mark_row.get("theta"), 0.0)
    gamma = _f(mark_row.get("gamma"), 0.0)
    vega = _f(mark_row.get("vega"), 0.0)

    oi_qty = _f(oi_row.get("sumOpenInterest"), 0.0)
    oi_usd = _f(oi_row.get("sumOpenInterestUsd"), 0.0)

    if ask <= 0.0:
        liq_grade = "no_ask"
        spread_pct: Optional[float] = None
        liq_label_zh = "无卖盘"
    elif bid <= 0.0:
        liq_grade = "no_bid"
        spread_pct = 999.0
        liq_label_zh = "无买盘"
    else:
        denom = max(mark if mark > 0 else ask, 1e-9)
        spread_pct = round((ask - bid) / denom * 100.0, 1)
        if spread_pct <= 8.0:
            liq_grade = "good"
            liq_label_zh = f"优 {spread_pct:.1f}%"
        elif spread_pct <= 20.0:
            liq_grade = "fair"
            liq_label_zh = f"中 {spread_pct:.1f}%"
        else:
            liq_grade = "vacuum"
            liq_label_zh = f"真空 {spread_pct:.0f}%"

    entry_px = ask if ask > 0 else mark
    breakeven = (strike + entry_px) if side == "CALL" else max(0.0, strike - entry_px)
    if spot > 0 and entry_px > 0:
        be_move_pct = (
            ((breakeven - spot) / spot * 100.0)
            if side == "CALL"
            else ((spot - breakeven) / spot * 100.0)
        )
        be_move_pct = round(be_move_pct, 2)
    else:
        be_move_pct = None

    daily_theta_usd = round(abs(theta) * unit, 2)
    theta_pct_of_ask = round(abs(theta) / entry_px * 100.0, 1) if entry_px > 0 else None
    is_itm = (strike < spot) if side == "CALL" else (strike > spot)
    is_golden_delta = (
        0.22 <= abs(delta) <= 0.55
        and liq_grade in ("good", "fair")
        and dte_days >= 1.5
    )

    target_fit = "none"
    if decision and entry_px > 0 and breakeven > 0:
        if side == "CALL":
            t1 = _f(decision.get("bull_t1"), 0.0)
            t2 = _f(decision.get("bull_t2"), 0.0)
            if t1 > 0 and breakeven <= t1:
                target_fit = "within_t1"
            elif t2 > 0 and breakeven <= t2:
                target_fit = "within_t2"
            elif t2 > 0:
                target_fit = "beyond_t2"
        else:
            t1 = _f(decision.get("bear_t1"), 0.0)
            t2 = _f(decision.get("bear_t2"), 0.0)
            if t1 > 0 and breakeven >= t1:
                target_fit = "within_t1"
            elif t2 > 0 and breakeven >= t2:
                target_fit = "within_t2"
            elif t2 > 0:
                target_fit = "beyond_t2"

    return {
        "symbol": sym,
        "side": side,
        "strike": strike,
        "unit": unit,
        "price_scale": price_scale,
        "bid": bid,
        "ask": ask,
        "mark": mark,
        "last": last,
        "bid_iv": bid_iv,
        "mark_iv": mark_iv,
        "ask_iv": ask_iv,
        "delta": round(delta, 4),
        "theta": round(theta, 4),
        "gamma": round(gamma, 6),
        "vega": round(vega, 4),
        "volume": round(volume, 2),
        "amount": round(amount, 2),
        "oi_qty": round(oi_qty, 2),
        "oi_usd": round(oi_usd, 0),
        "spread_pct": spread_pct,
        "liq_grade": liq_grade,
        "liq_label_zh": liq_label_zh,
        "entry_px": round(entry_px, max(2, min(price_scale, 4))),
        "breakeven": round(breakeven, max(2, min(price_scale, 4))),
        "be_move_pct": be_move_pct,
        "daily_theta_usd": daily_theta_usd,
        "theta_pct_of_ask": theta_pct_of_ask,
        "is_itm": is_itm,
        "is_golden_delta": is_golden_delta,
        "target_fit": target_fit,
    }


async def fetch_options_chain(
    underlying: str = "BTCUSDT",
    expiry: str = "",
    interval: str = "4h",
    force: bool = False,
) -> Dict[str, Any]:
    now_ms = time.time() * 1000.0
    now_ts = int(now_ms // 1000)

    info_res, mark_res, tick_res = await asyncio.gather(
        _get_exchange_info(force=force),
        _get_mark_list(force=force),
        _get_ticker_list(force=force),
        return_exceptions=True,
    )
    info = info_res if isinstance(info_res, dict) else {"optionSymbols": []}
    mark_list = mark_res if isinstance(mark_res, list) else []
    tick_list = tick_res if isinstance(tick_res, list) else []
    all_symbols: List[Dict[str, Any]] = info.get("optionSymbols") or []

    if not all_symbols:
        return {
            "ok": False,
            "error": "币安期权 exchangeInfo 暂不可用，请稍后重试",
            "underlyings": [],
            "expiries": [],
            "rows": [],
            "top_picks": [],
        }

    mark_map = {m.get("symbol"): m for m in mark_list if isinstance(m, dict) and m.get("symbol")}
    tick_map = {t.get("symbol"): t for t in tick_list if isinstance(t, dict) and t.get("symbol")}

    # Group contracts by underlying & gather summary index prices from ticker exercisePrice
    by_underlying: Dict[str, List[Dict[str, Any]]] = {}
    ref_price_by_u: Dict[str, float] = {}
    for s in all_symbols:
        u = str(s.get("underlying") or "").upper()
        if not u:
            continue
        by_underlying.setdefault(u, []).append(s)
        if u not in ref_price_by_u:
            tk = tick_map.get(s.get("symbol")) or {}
            ex_px = _f(tk.get("exercisePrice"), 0.0)
            if ex_px > 0:
                ref_price_by_u[u] = ex_px

    ordered_u = [u for u in PREFERRED_UNDERLYINGS if u in by_underlying]
    for u in sorted(by_underlying.keys()):
        if u not in ordered_u:
            ordered_u.append(u)

    sel_u = (underlying or "BTCUSDT").strip().upper()
    if sel_u not in by_underlying:
        sel_u = ordered_u[0]
    sel_asset = _underlying_to_asset(sel_u)
    u_contracts = by_underlying[sel_u]

    # Build expiry list for selected underlying
    exp_map: Dict[str, int] = {}
    for s in u_contracts:
        sym = str(s.get("symbol") or "")
        parts = sym.split("-")
        code = parts[1] if len(parts) >= 4 else ""
        exp_ms = int(_f(s.get("expiryDate"), 0.0))
        if code and code not in exp_map:
            exp_map[code] = exp_ms

    expiries: List[Dict[str, Any]] = []
    for code in sorted(exp_map.keys()):
        exp_ms = exp_map[code]
        dte_sec = max(0.0, (exp_ms - now_ms) / 1000.0)
        dte_days = round(dte_sec / 86400.0, 2)
        expiries.append(
            {
                "code": code,
                "date": _exp_code_to_date(code),
                "expiry_ts": int(exp_ms // 1000),
                "dte_days": dte_days,
                "dte_label_zh": _fmt_dte_label(dte_sec),
                "is_swing_sweet": 5.0 <= dte_days <= 24.0,
            }
        )

    sel_exp_code = (expiry or "").strip()
    valid_codes = {e["code"] for e in expiries}
    if sel_exp_code not in valid_codes:
        # Prefer first expiry with >= 1.5 days left so users don't land on expiring 0DTE dust
        cand = next((e for e in expiries if e["dte_days"] >= 1.5), None)
        sel_exp_code = (cand or expiries[0])["code"] if expiries else ""

    sel_exp_obj = next((e for e in expiries if e["code"] == sel_exp_code), None)
    dte_days = sel_exp_obj["dte_days"] if sel_exp_obj else 0.0

    # Parallel fetch: exact index price + OI for selected expiry + cached Dual-MA decision
    spot_px, oi_list, decision = await asyncio.gather(
        _get_index_price(sel_u, force=force),
        _get_open_interest(sel_asset, sel_exp_code, force=force),
        _get_underlying_decision(sel_u, interval=interval),
    )
    if spot_px <= 0:
        spot_px = ref_price_by_u.get(sel_u, 0.0)
    if spot_px > 0:
        ref_price_by_u[sel_u] = spot_px

    oi_map = {o.get("symbol"): o for o in oi_list if isinstance(o, dict) and o.get("symbol")}

    # Build strike rows
    strikes_bucket: Dict[float, Dict[str, Any]] = {}
    vacuum_count = 0
    tradable_count = 0
    total_call_oi_usd = 0.0
    total_put_oi_usd = 0.0
    all_legs: List[Dict[str, Any]] = []

    for meta in u_contracts:
        sym = str(meta.get("symbol") or "")
        parts = sym.split("-")
        if len(parts) < 4 or parts[1] != sel_exp_code:
            continue
        strike = _f(meta.get("strikePrice"), 0.0)
        if strike <= 0:
            continue
        leg = _build_leg(
            meta=meta,
            mark_row=mark_map.get(sym) or {},
            tick_row=tick_map.get(sym) or {},
            oi_row=oi_map.get(sym) or {},
            spot=spot_px,
            dte_days=dte_days,
            decision=decision,
        )
        row = strikes_bucket.setdefault(strike, {"strike": strike, "call": None, "put": None})
        if leg["side"] == "CALL":
            row["call"] = leg
            total_call_oi_usd += leg["oi_usd"]
        else:
            row["put"] = leg
            total_put_oi_usd += leg["oi_usd"]

        if leg["liq_grade"] in ("good", "fair"):
            tradable_count += 1
        else:
            vacuum_count += 1
        all_legs.append(leg)

    rows = [strikes_bucket[k] for k in sorted(strikes_bucket.keys())]

    # ATM strike & IV
    atm_strike = 0.0
    atm_iv: Optional[float] = None
    if rows and spot_px > 0:
        atm_row = min(rows, key=lambda r: abs(r["strike"] - spot_px))
        atm_strike = atm_row["strike"]
        ivs = [
            leg["mark_iv"]
            for leg in (atm_row.get("call"), atm_row.get("put"))
            if leg and leg.get("mark_iv") is not None
        ]
        if ivs:
            atm_iv = round(sum(ivs) / len(ivs), 1)

    max_pain = _compute_max_pain(rows)
    pc_oi_ratio = round(total_put_oi_usd / total_call_oi_usd, 2) if total_call_oi_usd > 0 else None

    # Rank Top 3 Picks respecting Dual-MA recommended_side & strict liquidity floor
    rec_side = decision["recommended_side"] if decision else "BOTH"
    allowed_sides: Tuple[str, ...]
    if rec_side == "CALL":
        allowed_sides = ("CALL",)
    elif rec_side == "PUT":
        allowed_sides = ("PUT",)
    else:
        allowed_sides = ("CALL", "PUT")

    candidates = [
        leg
        for leg in all_legs
        if leg["side"] in allowed_sides
        and leg["liq_grade"] in ("good", "fair")
        and 0.22 <= abs(leg["delta"]) <= 0.55
    ]
    candidates.sort(
        key=lambda l: (
            0 if l["liq_grade"] == "good" else 1,
            0 if l["target_fit"] == "within_t1" else (1 if l["target_fit"] == "within_t2" else 2),
            l["spread_pct"] if l["spread_pct"] is not None else 999.0,
            abs(abs(l["delta"]) - 0.38),
        )
    )
    top_picks = [
        {
            "symbol": c["symbol"],
            "side": c["side"],
            "strike": c["strike"],
            "entry_px": c["entry_px"],
            "mark_iv": c["mark_iv"],
            "delta": c["delta"],
            "spread_pct": c["spread_pct"],
            "liq_grade": c["liq_grade"],
            "breakeven": c["breakeven"],
            "be_move_pct": c["be_move_pct"],
            "daily_theta_usd": c["daily_theta_usd"],
            "theta_pct_of_ask": c["theta_pct_of_ask"],
            "target_fit": c["target_fit"],
            "oi_usd": c["oi_usd"],
        }
        for c in candidates[:3]
    ]

    underlyings_out = [
        {
            "symbol": u,
            "asset": _underlying_to_asset(u),
            "index_price": round(ref_price_by_u.get(u, 0.0), 4 if ref_price_by_u.get(u, 0.0) < 10 else 2),
            "contract_count": len(by_underlying[u]),
            "expiry_count": len({str(s.get("symbol") or "").split("-")[1] for s in by_underlying[u] if len(str(s.get("symbol") or "").split("-")) >= 4}),
        }
        for u in ordered_u
    ]

    total_legs = tradable_count + vacuum_count
    vacuum_ratio = round(vacuum_count / total_legs * 100.0, 1) if total_legs > 0 else 0.0
    updated_at = datetime.fromtimestamp(now_ts, tz=timezone.utc).strftime("%H:%M:%S")

    return {
        "ok": True,
        "underlying": sel_u,
        "asset": sel_asset,
        "spot_price": round(spot_px, 4 if spot_px < 10 else 2),
        "expiry": sel_exp_obj,
        "underlyings": underlyings_out,
        "expiries": expiries,
        "atm_strike": atm_strike,
        "atm_iv": atm_iv,
        "max_pain": max_pain,
        "total_call_oi_usd": round(total_call_oi_usd, 0),
        "total_put_oi_usd": round(total_put_oi_usd, 0),
        "pc_oi_ratio": pc_oi_ratio,
        "tradable_count": tradable_count,
        "vacuum_count": vacuum_count,
        "vacuum_ratio_pct": vacuum_ratio,
        "decision": decision,
        "top_picks": top_picks,
        "rows": rows,
        "ts": now_ts,
        "updated_at": updated_at,
    }
