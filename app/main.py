from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.signals import score_market_klines

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
BINANCE_URL = os.getenv("BINANCE_BASE_URL", "https://api.binance.com").rstrip("/")
OKX_URL = os.getenv("OKX_BASE_URL", "https://www.okx.com").rstrip("/")
TIMEOUT = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "12"))
app = FastAPI(title="QUANT SIGNALS", version="0.2.0", description="Spot screening and creator tools; no live trading.")
app.mount("/static", StaticFiles(directory=WEB), name="static")


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


@app.get("/")
async def home():
    return FileResponse(WEB / "index.html")


@app.get("/studio/video")
async def video_studio():
    return FileResponse(WEB / "video.html")


@app.get("/api/health")
async def health():
    return {"status": "ok", "app": "QUANT SIGNALS", "version": "0.2.0",
            "market": "SPOT", "mode": "analysis_only", "live_trading_enabled": False,
            "timestamp": now()}


async def get_json(base: str, path: str, params: dict[str, Any]) -> Any:
    async with httpx.AsyncClient(timeout=TIMEOUT, headers={"User-Agent": "QuantSignals/0.2"}) as client:
        response = await client.get(f"{base}{path}", params=params)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict):
            raise ValueError("Unexpected provider response")
        return payload


async def binance_markets(limit: int) -> list[dict[str, Any]]:
    info = await get_json(BINANCE_URL, "/api/v3/exchangeInfo", {"permissions": "SPOT"})
    tickers = await get_json(BINANCE_URL, "/api/v3/ticker/24hr", {})
    allowed = {x["symbol"] for x in info.get("symbols", []) if x.get("status") == "TRADING" and x.get("quoteAsset") == "USDT" and x.get("isSpotTradingAllowed", False)}
    rows = [{"symbol": x["symbol"], "last_price": float(x["lastPrice"]), "change_percent": float(x["priceChangePercent"]), "quote_volume": float(x["quoteVolume"])} for x in tickers if x.get("symbol") in allowed]
    return sorted(rows, key=lambda x: x["quote_volume"], reverse=True)[:limit]


async def okx_markets(limit: int) -> list[dict[str, Any]]:
    payload = await get_json(OKX_URL, "/api/v5/market/tickers", {"instType": "SPOT"})
    rows = []
    for x in payload.get("data", []):
        inst = x.get("instId", "")
        if not inst.endswith("-USDT") or not x.get("last") or not x.get("open24h"):
            continue
        last, opened = float(x["last"]), float(x["open24h"])
        rows.append({"symbol": inst.replace("-", ""), "last_price": last,
                     "change_percent": ((last / opened) - 1) * 100 if opened else 0.0,
                     "quote_volume": float(x.get("volCcy24h") or 0)})
    return sorted(rows, key=lambda x: x["quote_volume"], reverse=True)[:limit]


async def load_markets(limit: int):
    errors = []
    for provider, loader in (("Binance Spot public API", binance_markets), ("OKX Spot public API", okx_markets)):
        try:
            rows = await loader(limit)
            if rows:
                return {"provider": provider, "updated_at": now(), "markets": rows,
                        "fallback_used": provider.startswith("OKX")}
            errors.append(f"{provider}: empty response")
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            errors.append(f"{provider}: {type(exc).__name__}")
    raise HTTPException(status_code=502, detail="All market providers unavailable: " + "; ".join(errors))


async def load_klines(symbol: str, interval: str):
    try:
        rows = await get_json(BINANCE_URL, "/api/v3/klines", {"symbol": symbol, "interval": interval, "limit": 100})
        return rows, "Binance Spot public API"
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        inst = symbol[:-4] + "-USDT"
        mapping = {"1m":"1m", "5m":"5m", "15m":"15m", "1h":"1H", "4h":"4H", "1d":"1D"}
        payload = await get_json(OKX_URL, "/api/v5/market/candles", {"instId": inst, "bar": mapping[interval], "limit": "100"})
        data = list(reversed(payload.get("data", [])))
        candles = [[r[0], r[1], r[2], r[3], r[4], r[5]] for r in data]
        if not candles:
            raise ValueError("OKX returned no candles")
        return candles, "OKX Spot public API"


@app.get("/api/markets")
async def markets(limit: int = Query(30, ge=1, le=100)):
    return await load_markets(limit)


@app.get("/api/analyze/{symbol}")
async def analyze(symbol: str, interval: str = Query("15m", pattern="^(1m|5m|15m|1h|4h|1d)$")):
    normalized = symbol.upper()
    if not normalized.endswith("USDT") or not normalized[:-4].isalnum():
        raise HTTPException(status_code=400, detail="Use a Spot USDT pair, for example BTCUSDT.")
    try:
        candles, provider = await load_klines(normalized, interval)
        result = score_market_klines(candles)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError) as exc:
        raise HTTPException(status_code=502, detail=f"Market data or analysis unavailable: {type(exc).__name__}. No prices were fabricated.") from exc
    return {"symbol": normalized, "interval": interval, "provider": provider,
            "analyzed_at": now(), "mode": "analysis_only", **result}


@app.get("/api/content/{symbol}")
async def content_pack(symbol: str, score: int = Query(0, ge=0, le=100)):
    normalized = symbol.upper()
    if not normalized.endswith("USDT") or not normalized[:-4].isalnum():
        raise HTTPException(status_code=400, detail="Use a Spot USDT pair.")
    base = normalized[:-4]
    tags = ["#Crypto", "#SpotMarket", "#TechnicalAnalysis", "#QUANTSIGNALS", f"#{base}"]
    return {"symbol": normalized, "score": score, "generated_at": now(),
            "title_ar": f"مراقبة {base}: ماذا تقول مؤشرات Spot؟",
            "title_en": f"{base} market watch: Spot technical overview",
            "caption_ar": f"تحليل تعليمي لزوج {normalized} في سوق Spot. الدرجة {score}/100 أداة فرز تجريبية وليست احتمال ربح أو توصية مضمونة. تحقق من السعر والسيولة وإدارة المخاطر.\n\n" + " ".join(tags),
            "caption_en": f"Educational Spot-market review of {normalized}. Screening score: {score}/100; not a probability of profit or a guaranteed signal. Verify price, liquidity and risk.\n\n" + " ".join(tags),
            "hashtags": tags, "publishing": "manual_only",
            "disclaimer": "Educational analysis only. No live trading, no leverage, no guaranteed returns."}
