"""Experimental technical indicators for Spot-market screening.

Scores are filters for further review, not probabilities or investment advice.
"""
from __future__ import annotations

from math import isfinite
from typing import Any


def ema(values: list[float], period: int) -> float | None:
    if period <= 0 or len(values) < period:
        return None
    alpha = 2 / (period + 1)
    current = sum(values[:period]) / period
    for value in values[period:]:
        current = value * alpha + current * (1 - alpha)
    return current


def rsi(values: list[float], period: int = 14) -> float | None:
    if period <= 0 or len(values) <= period:
        return None
    changes = [values[i] - values[i - 1] for i in range(1, len(values))]
    gains = [max(change, 0.0) for change in changes]
    losses = [max(-change, 0.0) for change in changes]
    avg_gain = sum(gains[:period]) / period
    avg_loss = sum(losses[:period]) / period
    for gain, loss in zip(gains[period:], losses[period:]):
        avg_gain = ((period - 1) * avg_gain + gain) / period
        avg_loss = ((period - 1) * avg_loss + loss) / period
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    return 100 - (100 / (1 + avg_gain / avg_loss))


def score_market_klines(klines: list[list[Any]]) -> dict[str, Any]:
    """Return a transparent screening score from Binance-style candles."""
    if len(klines) < 30:
        raise ValueError("At least 30 candles are required")
    closes = [float(row[4]) for row in klines]
    volumes = [float(row[5]) for row in klines]
    if not all(isfinite(v) and v > 0 for v in closes):
        raise ValueError("Invalid close prices")
    current = closes[-1]
    fast = ema(closes, 9)
    slow = ema(closes, 21)
    momentum = rsi(closes, 14)
    avg_volume = sum(volumes[-21:-1]) / 20
    volume_ratio = volumes[-1] / avg_volume if avg_volume > 0 else 0.0

    score = 0
    reasons: list[str] = []
    if fast is not None and slow is not None and fast > slow:
        score += 25
        reasons.append("EMA 9 فوق EMA 21")
    if momentum is not None and 50 <= momentum <= 70:
        score += 20
        reasons.append("RSI ضمن نطاق زخم إيجابي")
    if volume_ratio >= 1.5:
        score += 25
        reasons.append("حجم التداول أعلى من متوسطه")
    if current > closes[-2]:
        score += 10
        reasons.append("الإغلاق الأخير أعلى من السابق")
    if fast is not None and current > fast:
        score += 20
        reasons.append("السعر أعلى من EMA 9")

    status = "watch" if score >= 60 else "no_signal"
    if score >= 85:
        status = "strong_review"
    elif score >= 70:
        status = "review"

    return {
        "score": score,
        "status": status,
        "last_price": current,
        "rsi_14": round(momentum, 2) if momentum is not None else None,
        "ema_9": round(fast, 8) if fast is not None else None,
        "ema_21": round(slow, 8) if slow is not None else None,
        "volume_ratio": round(volume_ratio, 2),
        "reasons": reasons,
        "disclaimer": "درجة فرز تجريبية وليست احتمال ربح أو توصية تداول.",
    }
