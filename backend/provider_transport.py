"""Disabled-by-default external evidence transport. No application route imports it.

Only a trusted, explicitly approved composition root may construct an adapter.
No credentials, provider bodies, or underlying exceptions are logged.
"""
import json
import re
from urllib.error import URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from evidence_inference import Selection, _PURPOSES, _SIGNALS

_URL = "https://api.openai.com/v1/responses"
_MAX_BODY = 256 * 1024
_TIMEOUT = 8


class ProviderUnavailable(RuntimeError):
    pass


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON field")
        result[key] = value
    return result


def _parse_json(data):
    def reject_constant(_):
        raise ValueError("Invalid JSON constant")
    return json.loads(data, object_pairs_hook=_unique_pairs, parse_constant=reject_constant)


def _post(key, payload):
    """Fixed HTTPS destination, no proxy, redirects, retry or unbounded body."""
    try:
        req = Request(_URL, data=json.dumps(payload, allow_nan=False).encode("utf-8"),
                      headers={"Authorization": "Bearer " + key,
                               "Content-Type": "application/json", "Accept": "application/json"},
                      method="POST")
        with build_opener(ProxyHandler({}), _NoRedirect()).open(req, timeout=_TIMEOUT) as response:
            if response.status != 200 or response.headers.get_content_type() != "application/json":
                raise ValueError("Unexpected response")
            data = response.read(_MAX_BODY + 1)
            if len(data) > _MAX_BODY:
                raise ValueError("Response exceeds limit")
            return _parse_json(data)
    except (URLError, OSError, ValueError, TypeError, UnicodeError):
        raise ProviderUnavailable("Evidence provider unavailable") from None


def _validate_request(request):
    if type(request) is not dict or set(request) != {"schema_version", "purpose", "items"}:
        raise ValueError("Unsupported provider input")
    if (type(request["schema_version"]) is not int or request["schema_version"] != 1
            or type(request["purpose"]) is not str or request["purpose"] not in _PURPOSES):
        raise ValueError("Unsupported provider input")
    items = request["items"]
    if type(items) is not list or not 1 <= len(items) <= 10:
        raise ValueError("Unsupported provider items")
    for i, item in enumerate(items, 1):
        if (type(item) is not dict or set(item) != {"alias", "signal", "needs_review"}
                or item["alias"] != f"E{i}" or type(item["alias"]) is not str
                or type(item["signal"]) is not str or item["signal"] not in _SIGNALS
                or type(item["needs_review"]) is not bool):
            raise ValueError("Unsupported provider item")
    # Only a newly constructed categorical object reaches the transport.
    return {"schema_version": 1, "purpose": request["purpose"],
            "items": [{"alias": x["alias"], "signal": x["signal"], "needs_review": x["needs_review"]} for x in items]}


class OpenAISelectionProvider:
    """Bounded Responses API adapter; no default model, budget or activation.

    The injected post callable is for isolated fixture tests only. The real
    transport never accepts a custom host. An approved project-level quota and
    privacy review must precede any wiring to the application.
    """
    def __init__(self, *, api_key: str, model: str, approved: bool = False, post=None):
        if approved is not True:
            raise ValueError("Provider is not approved")
        if (type(api_key) is not str or not re.fullmatch(r"[!-~]{1,512}", api_key)
                or type(model) is not str or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,127}", model)):
            raise ValueError("Invalid provider configuration")
        self._key = api_key
        self._model = model
        self._post = _post if post is None else post

    def select(self, request: dict):
        safe = _validate_request(request)
        aliases = [x["alias"] for x in safe["items"]]
        payload = {"model": self._model, "store": False, "max_output_tokens": 256,
                   "input": [
                       {"role": "system", "content": "Order all supplied evidence aliases for attention. Return every alias exactly once. Do not infer employee performance, pay, or actions."},
                       {"role": "user", "content": json.dumps(safe, separators=(",", ":"))}],
                   "text": {"format": {"type": "json_schema", "name": "evidence_order", "strict": True,
                       "schema": {"type": "object", "properties": {"selected_aliases": {
                           "type": "array", "items": {"type": "string", "enum": aliases}}},
                           "required": ["selected_aliases"], "additionalProperties": False}}}}
        try:
            response = self._post(self._key, payload)
            if type(response) is not dict or response.get("status") != "completed":
                raise ValueError("Incomplete provider output")
            if type(response.get("output")) is not list:
                raise ValueError("Unexpected provider output")
            messages = []
            for item in response["output"]:
                if type(item) is not dict:
                    raise ValueError("Unexpected provider output")
                # Reasoning items may be present but never enter application data.
                if item.get("type") == "reasoning":
                    continue
                if item.get("type") != "message" or item.get("role") != "assistant" or item.get("status") != "completed":
                    raise ValueError("Unexpected provider message")
                messages.append(item)
            if len(messages) != 1:
                raise ValueError("Unexpected provider messages")
            content = messages[0].get("content")
            if type(content) is not list or len(content) != 1 or type(content[0]) is not dict:
                raise ValueError("Unexpected provider content")
            if content[0].get("type") != "output_text" or type(content[0].get("text")) is not str or len(content[0]["text"]) > 1024:
                raise ValueError("Unexpected provider content")
            selected = Selection.model_validate(_parse_json(content[0]["text"])).selected_aliases
            if len(selected) != len(aliases) or set(selected) != set(aliases):
                raise ValueError("Invalid alias permutation")
            return {"selected_aliases": selected}
        except Exception:
            raise ProviderUnavailable("Evidence provider returned no usable selection") from None
