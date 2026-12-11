from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.signals import score_market_klines

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
BASE_URL = os.getenv("MARKET_DATA_BASE_URL", "https://api.binance.com").rstrip("/")
TIMEOUT = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "12"))

app = FastAPI(title="QUANT SIGNALS", version="0.1.0", description="Spot market screening; no live trading.")
app.mount("/static", StaticFiles(directory=WEB), name="static")


@app.get("/")
async def home():
    return FileResponse(WEB / "index.html")


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "app": "QUANT SIGNALS",
        "version": "0.1.0",
        "market": "SPOT",
        "live_trading_enabled": False,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


async def market_get(path: str, params: dict):
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            response = await client.get(f"{BASE_URL}{path}", params=params)
            response.raise_for_status()
            return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Market data provider unavailable: {type(exc).__name__}. No prices were fabricated.",
        ) from exc


@app.get("/api/markets")
async def markets(limit: int = Query(30, ge=1, le=100)):
    exchange = await market_get("/api/v3/exchangeInfo", {"permissions": "SPOT"})
    allowed = {
        item["symbol"] for item in exchange.get("symbols", [])
        if item.get("status") == "TRADING"
        and item.get("quoteAsset") == "USDT"
        and item.get("isSpotTradingAllowed", False)
    }
    tickers = await market_get("/api/v3/ticker/24hr", {})
    rows = [
        {
            "symbol": row["symbol"],
            "last_price": float(row["lastPrice"]),
            "change_percent": float(row["priceChangePercent"]),
            "quote_volume": float(row["quoteVolume"]),
        }
        for row in tickers if row.get("symbol") in allowed
    ]
    rows.sort(key=lambda row: row["quote_volume"], reverse=True)
    return {"provider": "Binance Spot public API", "updated_at": datetime.now(timezone.utc).isoformat(), "markets": rows[:limit]}


@app.get("/api/analyze/{symbol}")
async def analyze(symbol: str, interval: str = Query("15m", pattern="^(1m|5m|15m|1h|4h|1d)$")):
    normalized = symbol.upper()
    if not normalized.endswith("USDT") or not normalized.replace("USDT", "").isalnum():
        raise HTTPException(status_code=400, detail="Use a Spot USDT pair, for example BTCUSDT.")
    candles = await market_get("/api/v3/klines", {"symbol": normalized, "interval": interval, "limit": 100})
    try:
        result = score_market_klines(candles)
    except (ValueError, TypeError, IndexError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "symbol": normalized,
        "interval": interval,
        "provider": "Binance Spot public API",
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
        "mode": "analysis_only",
        **result,
    }
