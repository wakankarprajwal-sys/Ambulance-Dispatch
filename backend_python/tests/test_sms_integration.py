import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from app.core.config import settings
from app.services.sms_service import Fast2SmsService


def test_indian_phone_validation():
    assert Fast2SmsService.validate_indian_phone("9876543210") == (True, "9876543210")
    assert Fast2SmsService.validate_indian_phone("+91 98765-43210") == (True, "9876543210")
    assert Fast2SmsService.validate_indian_phone("09876543210") == (True, "9876543210")

    ok, _ = Fast2SmsService.validate_indian_phone("1234567890")
    assert ok is False
    ok, _ = Fast2SmsService.validate_indian_phone("98765")
    assert ok is False


def test_short_messages_fit_single_segment():
    for ev in ("BOOKED", "ASSIGNED", "DISPATCHED", "ARRIVED"):
        text = Fast2SmsService.build_short_message(ev, "EMS-12345-ABC", "AMB-001")
        assert len(text) <= 160, f"{ev} message exceeded 160 chars: {len(text)}"
        assert "EMS-12345-ABC" in text


@pytest.mark.asyncio
async def test_quick_sms_payload_without_dlt(monkeypatch):
    monkeypatch.setattr(settings, "SMS_ENABLED", True)
    monkeypatch.setattr(settings, "SMS_PROVIDER", "FAST2SMS")
    monkeypatch.setattr(settings, "FAST2SMS_API_KEY", "dummy-key")
    monkeypatch.setattr(settings, "FAST2SMS_ROUTE", "q")

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"return": True, "request_id": "quick-req-99"}

    mock_post = AsyncMock(return_value=mock_resp)
    mock_async_client = MagicMock()
    mock_async_client.__aenter__ = AsyncMock(return_value=MagicMock(post=mock_post))
    mock_async_client.__aexit__ = AsyncMock(return_value=False)

    svc = Fast2SmsService()
    with patch("httpx.AsyncClient", return_value=mock_async_client):
        res = await svc.send_sms(
            phone="+919876543210",
            message="Sanjivani: AMB-001 assigned for EMS-2. Crew preparing dispatch.",
            event_type="ASSIGNED",
            emergency_id="EMS-2",
        )

    assert res["success"] is True
    assert res["status"] == "SENT"
    assert res["route"] == "q"
    sent_json = mock_post.call_args.kwargs["json"]
    assert sent_json["route"] == "q"
    assert sent_json["numbers"] == "9876543210"
    assert "sender_id" not in sent_json
    assert "entity_id" not in sent_json
    assert "variables_values" not in sent_json


@pytest.mark.asyncio
async def test_non_q_route_does_not_silently_switch(monkeypatch):
    monkeypatch.setattr(settings, "SMS_ENABLED", True)
    monkeypatch.setattr(settings, "SMS_PROVIDER", "FAST2SMS")
    monkeypatch.setattr(settings, "FAST2SMS_API_KEY", "dummy-key")
    monkeypatch.setattr(settings, "FAST2SMS_ROUTE", "dlt")

    svc = Fast2SmsService()
    with patch("httpx.AsyncClient") as mock_client:
        res = await svc.send_sms(
            phone="9876543210",
            message="Sanjivani: Booking EMS-1 confirmed.",
            event_type="BOOKED",
            emergency_id="EMS-1",
        )
        mock_client.assert_not_called()
    assert res["success"] is False
    assert res["status"] == "INVALID_ROUTE"


@pytest.mark.asyncio
async def test_sms_disabled_and_duplicate_guard(monkeypatch):
    svc = Fast2SmsService()
    monkeypatch.setattr(settings, "SMS_ENABLED", False)
    res = await svc.notify_emergency_event("EMS-3", "9876543210", "BOOKED")
    assert res["status"] == "DISABLED"

    monkeypatch.setattr(settings, "SMS_ENABLED", True)
    monkeypatch.setattr(settings, "SMS_PROVIDER", "MOCK")
    with patch.object(svc, "_is_duplicate", return_value=True):
        dup_res = await svc.notify_emergency_event("EMS-3", "9876543210", "BOOKED")
        assert dup_res["status"] == "SKIPPED_DUPLICATE"


@pytest.mark.asyncio
async def test_network_error_does_not_raise(monkeypatch):
    monkeypatch.setattr(settings, "SMS_ENABLED", True)
    monkeypatch.setattr(settings, "SMS_PROVIDER", "FAST2SMS")
    monkeypatch.setattr(settings, "FAST2SMS_API_KEY", "dummy-key")
    monkeypatch.setattr(settings, "FAST2SMS_ROUTE", "q")

    mock_post = AsyncMock(side_effect=RuntimeError("Network timeout"))
    mock_async_client = MagicMock()
    mock_async_client.__aenter__ = AsyncMock(return_value=MagicMock(post=mock_post))
    mock_async_client.__aexit__ = AsyncMock(return_value=False)

    svc = Fast2SmsService()
    with patch("httpx.AsyncClient", return_value=mock_async_client):
        res = await svc.send_sms(
            phone="9876543210",
            message="Sanjivani: Booking EMS-4 confirmed.",
            event_type="BOOKED",
            emergency_id="EMS-4",
        )
    assert res["success"] is False
    assert res["status"] == "EXCEPTION"
