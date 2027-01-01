import json
import pytest
from evidence_inference import EvidenceFeature, select_evidence
from provider_transport import OpenAISelectionProvider, ProviderUnavailable, _NoRedirect, _parse_json


def completed(text):
    return {"status": "completed", "output": [{"type": "message", "role": "assistant",
        "status": "completed", "content": [{"type": "output_text", "text": text}]}]}


def adapter(post, approved=True):
    return OpenAISelectionProvider(api_key="synthetic-token", model="fixture-model", approved=approved, post=post)


def test_disabled_and_categorical_input_only():
    calls = []
    def post(key, payload):
        calls.append(payload)
        return completed('{"selected_aliases":["E2","E1"]}')
    with pytest.raises(ValueError):
        adapter(post, approved=1)
    provider = adapter(post)
    features = (EvidenceFeature("blocked", True), EvidenceFeature("stable", False))
    assert select_evidence("okr_health", features, provider=provider).mode == "rules_v2"
    assert calls == []
    result = select_evidence("okr_health", features, provider=provider, approved=True)
    assert result.indices == (1, 0)
    assert result.mode == "model_assisted_v1"
    assert len(calls) == 1
    request = calls[0]
    assert request["store"] is False and request["max_output_tokens"] == 256
    assert json.loads(request["input"][1]["content"]) == {
        "schema_version": 1, "purpose": "okr_health",
        "items": [{"alias": "E1", "signal": "blocked", "needs_review": True},
                  {"alias": "E2", "signal": "stable", "needs_review": False}]}
    assert "synthetic-token" not in json.dumps(request)
    invalid = {"schema_version": 1, "purpose": "okr_health", "items": [
        {"alias": "E1", "signal": "stable", "needs_review": False, "employee": "private"}]}
    with pytest.raises(ValueError):
        provider.select(invalid)
    assert len(calls) == 1


@pytest.mark.parametrize("response", [
    {"status": "incomplete"},
    {"status": "completed", "output": [{"type": "message", "role": "assistant", "status":"completed",
                                      "content": [{"type": "refusal", "refusal": "no"}]}]},
    completed('{"selected_aliases":["E1","E1"]}'),
    completed('{"selected_aliases":["E1"]}'),
    completed('{"selected_aliases":["E1","E2"],"text":"extra"}'),
    completed('{"selected_aliases":["E1"],"selected_aliases":["E1","E2"]}'),
    completed('{"selected_aliases":["E1","E3"]}'),
])
def test_bad_provider_responses_fall_back(response):
    provider = adapter(lambda key, data: response)
    features = (EvidenceFeature("variance", True), EvidenceFeature("stable", False))
    result = select_evidence("payroll_audit", features, provider=provider, approved=True)
    assert result.mode == "rules_v2" and result.indices == (0, 1)


def test_transport_failure_is_sanitized():
    def unavailable(*args):
        raise RuntimeError("sensitive provider body")
    provider = adapter(unavailable)
    with pytest.raises(ProviderUnavailable, match="no usable selection") as exc:
        provider.select({"schema_version": 1, "purpose": "review_evidence", "items": [
            {"alias": "E1", "signal": "observed", "needs_review": False}]})
    assert "sensitive" not in str(exc.value)
    assert _NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.com") is None
    with pytest.raises(ValueError):
        _parse_json('{"x":NaN}')


def test_fixed_transport_rejects_oversize_and_does_not_redirect(monkeypatch):
    import provider_transport as module
    from email.message import Message
    calls = []
    class Response:
        status = 200
        headers = Message()
        headers["Content-Type"] = "application/json"
        def __enter__(self): return self
        def __exit__(self, *args): return False
        def read(self, size):
            calls.append(size)
            return b"x" * size
    class Opener:
        def open(self, request, timeout):
            assert request.full_url == "https://api.openai.com/v1/responses"
            assert request.method == "POST" and timeout == 8
            assert request.get_header("Authorization") == "Bearer synthetic-token"
            return Response()
    def build(*handlers):
        assert handlers[0].proxies == {}
        assert isinstance(handlers[1], module._NoRedirect)
        return Opener()
    monkeypatch.setattr(module, "build_opener", build)
    with pytest.raises(ProviderUnavailable):
        module._post("synthetic-token", {"store": False})
    assert calls == [256 * 1024 + 1]
