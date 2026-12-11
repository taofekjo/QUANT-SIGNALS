from app.signals import ema, rsi, score_market_klines


def candles(values=None, volumes=None):
    values = values or [100 + i * 0.4 for i in range(60)]
    volumes = volumes or [1000.0] * len(values)
    return [[i, v, v, v, v, volumes[i]] for i, v in enumerate(values)]


def test_ema_requires_enough_values():
    assert ema([1, 2], 3) is None
    assert ema([1, 2, 3], 2) is not None


def test_rsi_flat_market_is_neutral():
    assert rsi([10.0] * 20) == 50.0


def test_rsi_rising_market_is_100():
    assert rsi([float(i) for i in range(20)]) == 100.0


def test_signal_score_rejects_too_few_candles():
    try:
        score_market_klines(candles([1.0] * 20))
    except ValueError as exc:
        assert "35 candles" in str(exc)
    else:
        raise AssertionError("Expected insufficient candle error")


def test_signal_includes_macd_and_score_bounds():
    result = score_market_klines(candles())
    assert 0 <= result["score"] <= 100
    assert "macd" in result and "macd_signal" in result
    assert result["disclaimer"]


def test_invalid_volumes_are_rejected():
    data = candles()
    data[-1][5] = -1
    try:
        score_market_klines(data)
    except ValueError as exc:
        assert "volumes" in str(exc)
    else:
        raise AssertionError("Expected invalid volume error")
