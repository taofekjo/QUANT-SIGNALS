from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_health_declares_analysis_only():
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["market"] == "SPOT"
    assert body["live_trading_enabled"] is False


def test_content_pack_is_manual_and_disclaimed():
    response = client.get("/api/content/BTCUSDT?score=72")
    assert response.status_code == 200
    body = response.json()
    assert body["score"] == 72
    assert body["publishing"] == "manual_only"
    assert "#BTC" in body["hashtags"]
    assert "not" in body["disclaimer"].lower() or "لا" in body["disclaimer"]


def test_content_rejects_non_usdt_pair():
    response = client.get("/api/content/BTCUSDC")
    assert response.status_code == 400
