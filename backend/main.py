"""
main.py — FastAPI 双均线交易台后端入口
"""

import asyncio
import sys
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from market_data import fetch_market_data, fetch_live_tick, search_symbols, get_symbol_info, normalize_crypto_symbol
from structure_engine import (
    analyze_structure,
    compute_dual_ma,
    apply_htf_to_risk_gates,
    get_timeframe_profile,
    build_unified_decision,
)
from macro_intel import fetch_macro_intelligence
from liquidation_engine import fetch_hyperliquid_liquidation
from options_chain_engine import fetch_options_chain
from derivatives_engine import fetch_derivatives_flow
from radar_engine import start_radar_loop, stop_radar_loop, get_radar_snapshot
from ma_alert_engine import (
    start_ma_alert_loop,
    stop_ma_alert_loop,
    list_ma_alerts as _list_ma_alerts,
    add_ma_alert as _add_ma_alert,
    toggle_ma_alert as _toggle_ma_alert,
    delete_ma_alert as _delete_ma_alert,
    save_channel_config as _save_alert_channel_config,
    send_test_notification as _send_test_ma_alert,
    run_ma_alert_scan_now as _run_ma_alert_scan_now,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    start_radar_loop()
    start_ma_alert_loop()
    try:
        yield
    finally:
        await stop_ma_alert_loop()
        await stop_radar_loop()


app = FastAPI(title="Dual-MA Trading Desk API", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


SYMBOL_LABELS = {
    "BTCUSDT": {"name": "比特币 Bitcoin", "exchange": "Binance"},
    "ETHUSDT": {"name": "以太坊 Ethereum", "exchange": "Binance"},
    "SOLUSDT": {"name": "Solana", "exchange": "Binance"},
    "BNBUSDT": {"name": "BNB", "exchange": "Binance"},
    "XRPUSDT": {"name": "XRP", "exchange": "Binance"},
    "DOGEUSDT": {"name": "Dogecoin", "exchange": "Binance"},
    "SUIUSDT": {"name": "Sui", "exchange": "Binance"},
    "AAPL": {"name": "Apple Inc.", "exchange": "NASDAQ"},
    "NVDA": {"name": "NVIDIA Corp.", "exchange": "NASDAQ"},
    "TSLA": {"name": "Tesla Inc.", "exchange": "NASDAQ"},
    "SPY": {"name": "SPDR S&P 500", "exchange": "NYSE"},
    "QQQ": {"name": "Invesco QQQ", "exchange": "NASDAQ"},
    "MSFT": {"name": "Microsoft", "exchange": "NASDAQ"},
    "META": {"name": "Meta Platforms", "exchange": "NASDAQ"},
    "AMZN": {"name": "Amazon.com", "exchange": "NASDAQ"},
    "000001.SS": {"name": "上证指数", "exchange": "SSE"},
    "600519.SS": {"name": "贵州茅台", "exchange": "SSE"},
    "300750.SZ": {"name": "宁德时代", "exchange": "SZSE"},
    "002594.SZ": {"name": "比亚迪", "exchange": "SZSE"},
    "601318.SS": {"name": "中国平安", "exchange": "SSE"},
    "000858.SZ": {"name": "五粮液", "exchange": "SZSE"},
}


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.get("/api/symbols")
async def list_symbols(
    market: str = Query("crypto", description="crypto | us | commodity"),
    q: str = Query("", description="search query"),
):
    items = await search_symbols(market, q)
    return {"market": market, "symbols": items}


@app.get("/api/liquidation")
async def hyperliquid_liquidation(
    symbol: str = Query("BTCUSDT"),
    interval: str = Query("1h"),
    force: int = Query(0, ge=0, le=1),
):
    symbol = normalize_crypto_symbol(symbol)
    return await fetch_hyperliquid_liquidation(symbol=symbol, interval=interval, force=bool(force))


@app.get("/api/options-chain")
async def binance_options_chain(
    underlying: str = Query("BTCUSDT"),
    expiry: str = Query(""),
    interval: str = Query("4h"),
    force: int = Query(0, ge=0, le=1),
):
    return await fetch_options_chain(
        underlying=underlying,
        expiry=expiry,
        interval=interval,
        force=bool(force),
    )


@app.get("/api/derivatives")
async def derivatives_flow(
    symbol: str = Query("BTCUSDT"),
    interval: str = Query("1h"),
    force: int = Query(0, ge=0, le=1),
):
    symbol = normalize_crypto_symbol(symbol)
    return await fetch_derivatives_flow(symbol=symbol, interval=interval, force=bool(force))


@app.get("/api/tick")
async def live_tick(
    market: str = Query("crypto"),
    symbol: str = Query("BTCUSDT"),
    interval: str = Query("1h"),
):
    if market == "crypto":
        symbol = normalize_crypto_symbol(symbol)
    return await fetch_live_tick(market=market, symbol=symbol, interval=interval)


@app.get("/api/macro")
async def macro_intel(
    market: str = Query("crypto"),
    symbol: str = Query("BTCUSDT"),
    force: int = Query(0, ge=0, le=1),
):
    if market == "crypto":
        symbol = normalize_crypto_symbol(symbol)
    return await fetch_macro_intelligence(market=market, symbol=symbol, force=bool(force))


import base64 as _b64
import html as _html
from pathlib import Path as _Path
from fastapi import Request as _Request, Response as _Response
from calendar_engine import fetch_calendar_data as _fetch_calendar_data, get_symbol_earnings_warning as _get_earnings_warning
from etf_plan_engine import fetch_etf_plan_data as _fetch_etf_plan_data


@app.get("/api/radar")
async def radar_overview(force: int = Query(0, ge=0, le=1)):
    return await get_radar_snapshot(force=bool(force))


@app.get("/api/calendar")
async def macro_earnings_calendar(force: int = Query(0, ge=0, le=1)):
    return await _fetch_calendar_data(force=bool(force))


@app.get("/api/etf-plan")
async def us_etf_plan(force: int = Query(0, ge=0, le=1)):
    return await _fetch_etf_plan_data(force=bool(force))


@app.get("/api/ma-alerts")
async def ma_alerts_list():
    return await _list_ma_alerts()


@app.post("/api/ma-alerts")
async def ma_alerts_create(request: _Request):
    try:
        payload = await request.json()
        return await _add_ma_alert(payload if isinstance(payload, dict) else {})
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.patch("/api/ma-alerts/{rule_id}")
async def ma_alerts_patch(rule_id: str, request: _Request):
    try:
        payload = await request.json()
    except Exception:
        payload = {}
    enabled = payload.get("enabled") if isinstance(payload, dict) else None
    return await _toggle_ma_alert(rule_id, enabled=enabled)


@app.delete("/api/ma-alerts/{rule_id}")
async def ma_alerts_delete(rule_id: str):
    return await _delete_ma_alert(rule_id)


@app.post("/api/ma-alerts/config")
async def ma_alerts_save_config(request: _Request):
    payload = await request.json()
    return await _save_alert_channel_config(payload if isinstance(payload, dict) else {})


@app.post("/api/ma-alerts/test")
async def ma_alerts_send_test():
    return await _send_test_ma_alert()


@app.post("/api/ma-alerts/check-now")
async def ma_alerts_check_now():
    return await _run_ma_alert_scan_now()


def _get_project_root() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent.parent


def _load_touch_icon_b64() -> str:
    root = _get_project_root()
    candidates = [
        root / "frontend" / "dist" / "apple-touch-icon.png",
        root / "frontend" / "public" / "apple-touch-icon.png",
    ]
    for p in candidates:
        if p.exists() and p.is_file():
            return _b64.b64encode(p.read_bytes()).decode("ascii")
    return ""


@app.api_route("/api/ios-profile", methods=["GET", "HEAD"])
async def download_ios_webclip_profile(request: _Request):
    proto = (request.headers.get("x-forwarded-proto") or request.url.scheme or "https").split(",")[0].strip()
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc).split(",")[0].strip()
    if host and "trycloudflare.com" in host:
        proto = "https"
    app_url = f"{proto}://{host}/" if host else "http://127.0.0.1:8766/"
    escaped_url = _html.escape(app_url, quote=True)

    icon_b64 = _load_touch_icon_b64()
    icon_block = f"\n\t\t\t<key>Icon</key>\n\t\t\t<data>{icon_b64}</data>" if icon_b64 else ""

    mobileconfig = f"""<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>PayloadContent</key>
\t<array>
\t\t<dict>
\t\t\t<key>FullScreen</key>
\t\t\t<true/>{icon_block}
\t\t\t<key>IgnoreManifestScope</key>
\t\t\t<false/>
\t\t\t<key>IsRemovable</key>
\t\t\t<true/>
\t\t\t<key>Label</key>
\t\t\t<string>双均线交易台</string>
\t\t\t<key>PayloadDescription</key>
\t\t\t<string>双均线交易台 Dual-MA Trading Desk 桌面独立看盘应用</string>
\t\t\t<key>PayloadDisplayName</key>
\t\t\t<string>双均线交易台</string>
\t\t\t<key>PayloadIdentifier</key>
\t\t\t<string>com.observatory.app.webclip</string>
\t\t\t<key>PayloadType</key>
\t\t\t<string>com.apple.webClip.managed</string>
\t\t\t<key>PayloadUUID</key>
\t\t\t<string>8E42B910-5F3C-4B21-9A08-7731D9E5A101</string>
\t\t\t<key>PayloadVersion</key>
\t\t\t<integer>1</integer>
\t\t\t<key>Precomposed</key>
\t\t\t<true/>
\t\t\t<key>URL</key>
\t\t\t<string>{escaped_url}</string>
\t\t</dict>
\t</array>
\t<key>PayloadDescription</key>
\t<string>一键将「双均线交易台 · Dual-MA Trading Desk」安装为 iPhone / iPad 主屏幕全屏独立 App</string>
\t<key>PayloadDisplayName</key>
\t<string>双均线交易台 · Dual-MA Trading Desk</string>
\t<key>PayloadIdentifier</key>
\t<string>com.observatory.app.profile</string>
\t<key>PayloadOrganization</key>
\t<string>Dual-MA Trading Desk</string>
\t<key>PayloadRemovalDisallowed</key>
\t<false/>
\t<key>PayloadType</key>
\t<string>Configuration</string>
\t<key>PayloadUUID</key>
\t<string>8E42B910-5F3C-4B21-9A08-7731D9E5A100</string>
\t<key>PayloadVersion</key>
\t<integer>1</integer>
</dict>
</plist>
"""
    return _Response(
        content=mobileconfig.encode("utf-8"),
        media_type="application/x-apple-aspen-config",
        headers={
            "Content-Disposition": 'attachment; filename="MarketObservatory.mobileconfig"',
            "Cache-Control": "no-store",
        },
    )


@app.get("/api/analyze")
async def analyze(
    market: str = Query("crypto"),
    symbol: str = Query("BTCUSDT"),
    interval: str = Query("1h"),
    limit: int = Query(1000, ge=50, le=1500),
    replay_index: int = Query(-1),
    ma_type: str = Query("ema"),
    ma_fast: int = Query(20, ge=2, le=250),
    ma_slow: int = Query(60, ge=3, le=500),
    force: int = Query(0, ge=0, le=1),
    htf_tangled_mode: str = Query("wait"),
):
    # 动态高一级周期大势锁 (15m->1H, 1H->4H, 4H->1D, 1D->1W, 1W 独立) — 与主K线并发拉取提速50%
    if market == "crypto":
        symbol = normalize_crypto_symbol(symbol)
    tf_prof = get_timeframe_profile(interval)
    htf_interval = tf_prof.get("htf") if replay_index < 0 else None

    primary_task = fetch_market_data(
        market=market,
        symbol=symbol,
        interval=interval,
        limit=limit,
        replay_index=replay_index,
        force=bool(force),
    )
    if htf_interval:
        htf_task = fetch_market_data(
            market=market,
            symbol=symbol,
            interval=htf_interval,
            limit=220,
            replay_index=-1,
            force=bool(force),
        )
        data, htf_data = await asyncio.gather(primary_task, htf_task, return_exceptions=True)
        if isinstance(data, Exception):
            data = {"error": str(data), "meta": {"symbol": symbol, "price": 0, "price_change": 0, "price_change_percent": 0, "source": "error"}, "candles": [], "total_candles": 0}
        if isinstance(htf_data, Exception):
            htf_data = None
    else:
        data = await primary_task
        htf_data = None

    if "error" in data:
        data["meta"]["interval"] = interval
        data["meta"]["market"] = market
        return {**data, "analysis": analyze_structure([], ma_type=ma_type, ma_fast=ma_fast, ma_slow=ma_slow, market=market, interval=interval)}

    candles = data["candles"]
    analysis = analyze_structure(candles, ma_type=ma_type, ma_fast=ma_fast, ma_slow=ma_slow, market=market, interval=interval)

    htf_lock = None
    if htf_interval and isinstance(htf_data, dict):
        try:
            if "error" not in htf_data and len(htf_data.get("candles", [])) >= 20:
                htf_ma = compute_dual_ma(htf_data["candles"], ma_type=ma_type, fast_period=ma_fast, slow_period=ma_slow)
                locked = htf_ma["trend"] in ("bearish", "rebound", "tangled")
                htf_prof = get_timeframe_profile(htf_interval)
                htf_lock = {
                    "interval": htf_interval,
                    "interval_zh": htf_prof["interval_zh"],
                    "locked": locked,
                    "trend": htf_ma["trend"],
                    "label_zh": htf_ma["trend_label_zh"],
                    "label_en": htf_ma["trend_label_en"],
                    "fast_val": htf_ma["fast_val"],
                    "slow_val": htf_ma["slow_val"],
                }
                if locked and analysis.get("buy_advice") and analysis["buy_advice"]["action"] in ("BUY", "ACCUMULATE"):
                    analysis["buy_advice"]["action"] = "WAIT"
                    analysis["buy_advice"]["action_zh"] = f"{htf_lock['interval_zh']}大势未解锁 · 观望"
                    analysis["buy_advice"]["action_en"] = f"{htf_interval.upper()} Locked · Wait"
                    analysis["buy_advice"]["position_zh"] = f"建议 0% 空仓（{htf_lock['interval_zh']}黄线仍在蓝线下方，小周期只当反弹）"
                    analysis["buy_advice"]["position_en"] = f"0% Cash ({htf_interval.upper()} MA still bearish)"
                    analysis["buy_advice"]["risk_parity_pct"] = 0.0
                if locked and analysis.get("options_advice") and analysis["options_advice"]["signal"] == "BUY_CALL":
                    analysis["options_advice"]["signal"] = "WAIT_IV"
                    analysis["options_advice"]["signal_zh"] = f"{htf_lock['interval_zh']}锁死 · 勿逆势买 Call"
                    analysis["options_advice"]["signal_en"] = f"{htf_interval.upper()} Locked · No Call"
                    analysis["options_advice"]["size_zh"] = f"0% 观望（{htf_lock['interval_zh']}仍为空头排列，逆势买 Call 极易归零）"
        except Exception:
            pass
    else:
        cur_ma = analysis.get("dual_ma")
        if cur_ma:
            htf_lock = {
                "interval": interval,
                "interval_zh": tf_prof["interval_zh"],
                "locked": cur_ma["trend"] in ("bearish", "rebound", "tangled"),
                "trend": cur_ma["trend"],
                "label_zh": cur_ma["trend_label_zh"],
                "label_en": cur_ma["trend_label_en"],
                "fast_val": cur_ma["fast_val"],
                "slow_val": cur_ma["slow_val"],
            }
    analysis["htf_lock"] = htf_lock
    if candles:
        apply_htf_to_risk_gates(
            analysis.get("plans"),
            htf_lock,
            candles[-1]["close"],
            analysis.get("dual_ma"),
            bool((analysis.get("buy_advice") or {}).get("crash_lock")),
        )

    # Layer 4 宏观仓位：统一取日线 MA200（优先复用已加载日线，不产生多余请求）
    daily_ma200 = None
    try:
        daily_candles = None
        if interval == "1d" and candles:
            daily_candles = candles
        elif htf_interval == "1d" and isinstance(htf_data, dict) and htf_data.get("candles"):
            daily_candles = htf_data["candles"]
        else:
            d_res = await fetch_market_data(
                market=market,
                symbol=symbol,
                interval="1d",
                limit=220,
                replay_index=-1,
                force=False,
            )
            if isinstance(d_res, dict) and d_res.get("candles"):
                daily_candles = d_res["candles"]
        if daily_candles and len(daily_candles) >= 200:
            daily_ma200 = sum(float(c["close"]) for c in daily_candles[-200:]) / 200.0
    except Exception:
        daily_ma200 = None

    decision = build_unified_decision(
        candles=candles,
        interval=interval,
        dual_ma=analysis.get("dual_ma") or {},
        htf_lock=htf_lock,
        plans=analysis.get("plans"),
        buy_advice=analysis.get("buy_advice"),
        bull_pct=int((analysis.get("bias") or {}).get("bull_pct") or 50),
        daily_ma200=daily_ma200,
        htf_tangled_mode=htf_tangled_mode,
    )
    analysis["decision"] = decision

    # 同步期权建议与唯一决策权限，严禁出现任何与 permission 冲突的 Call/Put 提示
    opt_adv = analysis.get("options_advice")
    if opt_adv and decision:
        perm = decision["permission"]
        sig = str(opt_adv.get("signal") or "")
        sig_zh = str(opt_adv.get("signal_zh") or "")
        if perm == "SHORT_ONLY" and (sig == "BUY_CALL" or "Call" in sig_zh or "回踩黄线买" in sig_zh):
            opt_adv["signal"] = "WAIT_IV"
            opt_adv["direction"] = "PUT"
            opt_adv["signal_zh"] = "统一权限 SHORT_ONLY · 禁买 Call，仅等反抽受阻买 Put"
            opt_adv["signal_en"] = "SHORT_ONLY · No Call; wait rebound for Put"
            opt_adv["size_zh"] = decision["headline_zh"]
        elif perm == "LONG_ONLY" and (sig == "BUY_PUT" or "Put" in sig_zh):
            opt_adv["signal"] = "WAIT_IV"
            opt_adv["direction"] = "CALL"
            opt_adv["signal_zh"] = "统一权限 LONG_ONLY · 禁买 Put，仅等回踩买 Call"
            opt_adv["signal_en"] = "LONG_ONLY · No Put; wait pullback for Call"
            opt_adv["size_zh"] = decision["headline_zh"]
        elif perm == "NONE" and (sig in ("BUY_CALL", "BUY_PUT") or "Call" in sig_zh or "Put" in sig_zh):
            opt_adv["signal"] = "WAIT_IV"
            opt_adv["direction"] = "WAIT"
            opt_adv["signal_zh"] = "统一权限 NONE · 空仓观望"
            opt_adv["signal_en"] = "NONE · Stay Flat"
            opt_adv["size_zh"] = decision["headline_zh"]

    info = get_symbol_info(data["meta"]["symbol"]) or SYMBOL_LABELS.get(data["meta"]["symbol"], {})
    data["meta"]["name"] = info.get("name", data["meta"]["symbol"])
    data["meta"]["exchange"] = info.get("exchange", data["meta"].get("source", "").upper())
    data["meta"]["interval"] = interval
    data["meta"]["market"] = market
    if info.get("sector"):
        data["meta"]["sector"] = info.get("sector")
        data["meta"]["sector_en"] = info.get("sector_en", "")

    if market == "us":
        earnings_warn = await _get_earnings_warning(data["meta"]["symbol"])
        if earnings_warn:
            analysis["earnings_warning"] = earnings_warn

    return {
        "meta": data["meta"],
        "candles": candles,
        "total_candles": data["total_candles"],
        "macd": analysis.pop("macd", []),
        "analysis": analysis,
    }


# PAPER_ARENA_PROXY_START
import httpx as _paper_httpx
from fastapi import Request as _PaperRequest
from fastapi.responses import Response as _PaperResponse

_PAPER_ARENA_UPSTREAM = "http://127.0.0.1:8091"


async def _proxy_paper_arena(request: _PaperRequest, upstream_path: str):
    url = f"{_PAPER_ARENA_UPSTREAM}{upstream_path}"
    if request.url.query:
        url = f"{url}?{request.url.query}"
    req_headers = {}
    if request.headers.get("content-type"):
        req_headers["Content-Type"] = request.headers["content-type"]
    if request.headers.get("x-forwarded-for"):
        req_headers["X-Forwarded-For"] = request.headers["x-forwarded-for"]
    body = await request.body() if request.method in ("POST", "PUT", "PATCH") else None
    try:
        async with _paper_httpx.AsyncClient(timeout=12.0) as client:
            r = await client.request(request.method, url, content=body, headers=req_headers)
    except _paper_httpx.HTTPError:
        raise HTTPException(status_code=503, detail="Paper Arena web service unavailable")
    media_type = r.headers.get("content-type", "application/octet-stream").split(";")[0].strip()
    headers = {"Cache-Control": r.headers.get("cache-control", "no-cache")}
    if request.method == "HEAD":
        return _PaperResponse(content=b"", status_code=r.status_code, media_type=media_type, headers=headers)
    return _PaperResponse(content=r.content, status_code=r.status_code, media_type=media_type, headers=headers)


@app.api_route("/paper", methods=["GET", "HEAD"])
@app.api_route("/paper/", methods=["GET", "HEAD"])
async def paper_arena_page(request: _PaperRequest):
    return await _proxy_paper_arena(request, "/paper")


@app.api_route("/api/paper/{subpath:path}", methods=["GET", "HEAD", "POST"])
async def paper_arena_api(subpath: str, request: _PaperRequest):
    return await _proxy_paper_arena(request, f"/api/paper/{subpath}")
# PAPER_ARENA_PROXY_END

DIST_DIR = _get_project_root() / "frontend" / "dist"
if DIST_DIR.is_dir():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
async def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path == "api":
        raise HTTPException(status_code=404, detail="API route not found")
    if not DIST_DIR.is_dir():
        raise HTTPException(status_code=404, detail="Frontend dist not built")

    candidate = (DIST_DIR / full_path).resolve()
    if (
        full_path
        and str(candidate).startswith(str(DIST_DIR.resolve()))
        and candidate.is_file()
    ):
        return FileResponse(candidate)

    index_file = DIST_DIR / "index.html"
    if not index_file.is_file():
        raise HTTPException(status_code=404, detail="index.html not found")
    return FileResponse(index_file, headers={"Cache-Control": "no-cache"})
