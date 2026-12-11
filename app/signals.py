"""Experimental technical indicators for Spot-market screening."""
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
    gains = [max(v, 0.0) for v in changes]
    losses = [max(-v, 0.0) for v in changes]
    avg_gain = sum(gains[:period]) / period
    avg_loss = sum(losses[:period]) / period
    for gain, loss in zip(gains[period:], losses[period:]):
        avg_gain = ((period - 1) * avg_gain + gain) / period
        avg_loss = ((period - 1) * avg_loss + loss) / period
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    return 100 - 100 / (1 + avg_gain / avg_loss)


def score_market_klines(klines: list[list[Any]]) -> dict[str, Any]:
    if len(klines) < 35:
        raise ValueError("At least 35 candles are required")
    closes = [float(row[4]) for row in klines]
    volumes = [float(row[5]) for row in klines]
    if not all(isfinite(v) and v > 0 for v in closes):
        raise ValueError("Invalid close prices")
    if not all(isfinite(v) and v >= 0 for v in volumes):
        raise ValueError("Invalid candle volumes")
    fast, slow = ema(closes, 9), ema(closes, 21)
    ema12, ema26 = ema(closes, 12), ema(closes, 26)
    macd = (ema12 - ema26) if ema12 is not None and ema26 is not None else None
    signal_line = None
    if len(closes) >= 34:
        macd_series = []
        for end in range(26, len(closes) + 1):
            e12, e26 = ema(closes[:end], 12), ema(closes[:end], 26)
            if e12 is not None and e26 is not None:
                macd_series.append(e12 - e26)
        signal_line = ema(macd_series, 9)
    momentum = rsi(closes, 14)
    avg_volume = sum(volumes[-21:-1]) / 20
    volume_ratio = volumes[-1] / avg_volume if avg_volume > 0 else 0.0
    score, reasons = 0, []
    if fast is not None and slow is not None and fast > slow:
        score += 20; reasons.append("EMA 9 فوق EMA 21")
    if momentum is not None and 50 <= momentum <= 70:
        score += 20; reasons.append("RSI ضمن نطاق زخم إيجابي")
    if volume_ratio >= 1.5:
        score += 20; reasons.append("حجم التداول أعلى من متوسطه")
    if closes[-1] > closes[-2]:
        score += 10; reasons.append("الإغلاق الأخير أعلى من السابق")
    if fast is not None and closes[-1] > fast:
        score += 15; reasons.append("السعر أعلى من EMA 9")
    if macd is not None and signal_line is not None and macd > signal_line:
        score += 15; reasons.append("MACD أعلى من خط الإشارة")
    status = "strong_review" if score >= 85 else "review" if score >= 70 else "watch" if score >= 55 else "no_signal"
    return {"score": score, "status": status, "last_price": closes[-1],
            "rsi_14": round(momentum, 2) if momentum is not None else None,
            "ema_9": round(fast, 8) if fast is not None else None,
            "ema_21": round(slow, 8) if slow is not None else None,
            "macd": round(macd, 10) if macd is not None else None,
            "macd_signal": round(signal_line, 10) if signal_line is not None else None,
            "volume_ratio": round(volume_ratio, 2), "reasons": reasons,
            "disclaimer": "درجة فرز تجريبية وليست احتمال ربح أو توصية تداول."}
