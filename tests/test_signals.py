from app.signals import ema, rsi, score_market_klines


def test_ema_requires_enough_values():
    assert ema([1, 2], 3) is None
    assert ema([1, 2, 3], 2) is not None


def test_rsi_flat_market_is_neutral():
    assert rsi([10.0] * 20) == 50.0


def test_signal_score_rejects_too_few_candles():
    try:
        score_market_klines([[0, 0, 0, 0, 1, 1]] * 10)
    except ValueError as exc:
        assert "30 candles" in str(exc)
    else:
        raise AssertionError("Expected insufficient candle error")
