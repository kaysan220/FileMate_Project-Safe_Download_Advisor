"""Lookup hash-only VirusTotal API v3, dengan cache dan output yang dibatasi."""
import copy
import json
import threading
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from flask import current_app

from ..common.kiriman import KirimanError

_API_URL = "https://www.virustotal.com/api/v3/files/{}"
_REPORT_URL = "https://www.virustotal.com/gui/file/{}"
_MAX_RESPONSE_BYTES = 1024 * 1024
_COUNT_FIELDS = ("malicious", "suspicious", "harmless", "undetected")
_CACHE = {}
_CACHE_LOCK = threading.Lock()
_GLOBAL_LOOKUP_TIMESTAMPS = []
_GLOBAL_LOOKUP_LOCK = threading.Lock()


class _NoRedirectHandler(HTTPRedirectHandler):
    """Jangan teruskan header API key ke URL redirect dari upstream."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _checked_at():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _result(status, checked_at=None, error_code=None, retry_after=None):
    result = {
        "provider": "virustotal",
        "status": status,
        "verdict": "unknown",
        "counts": None,
        "checkedAt": checked_at,
        "reportUrl": None,
    }
    if error_code:
        result["errorCode"] = error_code
    if retry_after is not None:
        result["retryAfterSeconds"] = retry_after
    return result


def _unavailable(error_code, retry_after=None):
    return _result(
        "unavailable",
        checked_at=_checked_at(),
        error_code=error_code,
        retry_after=retry_after,
    )


def _purge_expired(now):
    for sha256, (expires_at, _) in list(_CACHE.items()):
        if expires_at <= now:
            del _CACHE[sha256]


def _cache_get(sha256):
    now = time.monotonic()
    with _CACHE_LOCK:
        _purge_expired(now)
        cached = _CACHE.get(sha256)
        return copy.deepcopy(cached[1]) if cached else None


def _cache_put(sha256, result):
    ttl = current_app.config["VIRUSTOTAL_CACHE_TTL_DETIK"]
    max_entries = current_app.config["VIRUSTOTAL_CACHE_MAKS_ENTRI"]
    if ttl <= 0 or max_entries <= 0:
        return

    now = time.monotonic()
    with _CACHE_LOCK:
        _purge_expired(now)
        if sha256 not in _CACHE and len(_CACHE) >= max_entries:
            oldest = min(_CACHE, key=lambda key: _CACHE[key][0])
            del _CACHE[oldest]
        _CACHE[sha256] = (now + ttl, copy.deepcopy(result))


def reset_cache():
    """Kosongkan cache lookup (dipakai tes)."""
    with _CACHE_LOCK:
        _CACHE.clear()


def reset_global_rate_limit():
    """Kosongkan batas lookup global (dipakai tes)."""
    with _GLOBAL_LOOKUP_LOCK:
        _GLOBAL_LOOKUP_TIMESTAMPS.clear()


def global_lookup_usage():
    """Jumlah lookup yang dipesan dalam 24 jam terakhir dan batas hariannya."""
    daily_limit = current_app.config["VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI"]
    now = time.monotonic()
    with _GLOBAL_LOOKUP_LOCK:
        recent = [
            timestamp for timestamp in _GLOBAL_LOOKUP_TIMESTAMPS
            if now - timestamp < 24 * 60 * 60
        ]
        _GLOBAL_LOOKUP_TIMESTAMPS[:] = recent
        return len(recent), daily_limit


def _reserve_global_lookup():
    minute_limit = current_app.config["VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_MENIT"]
    daily_limit = current_app.config["VIRUSTOTAL_LOOKUP_GLOBAL_BATAS_PER_HARI"]
    now = time.monotonic()

    with _GLOBAL_LOOKUP_LOCK:
        recent = [
            timestamp for timestamp in _GLOBAL_LOOKUP_TIMESTAMPS
            if now - timestamp < 24 * 60 * 60
        ]
        minute_count = sum(now - timestamp < 60 for timestamp in recent)
        limit_reached = (
            minute_limit <= 0
            or minute_count >= minute_limit
            or daily_limit <= 0
            or len(recent) >= daily_limit
        )
        if limit_reached:
            _GLOBAL_LOOKUP_TIMESTAMPS[:] = recent
            raise KirimanError(
                "Batas lookup VirusTotal global telah tercapai. Coba lagi nanti.",
                429,
            )

        recent.append(now)
        _GLOBAL_LOOKUP_TIMESTAMPS[:] = recent


def _urlopen_no_redirect(request, timeout):
    return build_opener(_NoRedirectHandler()).open(request, timeout=timeout)


def _retry_after_seconds(headers):
    value = headers.get("Retry-After") if headers else None
    if not value or not value.isdigit() or len(value) > 10:
        return None
    return min(int(value), 24 * 60 * 60)


def _handle_http_error(error):
    status = error.code
    retry_after = _retry_after_seconds(error.headers)
    if error.fp is not None:
        error.close()
    if status == 404:
        return _result("not_found", checked_at=_checked_at())
    if status == 429:
        return _unavailable("upstream_rate_limited", retry_after)
    if status in (401, 403):
        return _unavailable("upstream_authentication_failed")
    return _unavailable("upstream_http_error")


def _parse_report(payload, sha256):
    try:
        document = json.loads(payload)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _unavailable("upstream_invalid_response")

    if not isinstance(document, dict):
        return _unavailable("upstream_invalid_response")
    file_data = document.get("data")
    if not isinstance(file_data, dict):
        return _unavailable("upstream_invalid_response")
    returned_hash = file_data.get("id")
    attributes = file_data.get("attributes")
    if (not isinstance(returned_hash, str) or returned_hash.lower() != sha256
            or not isinstance(attributes, dict)):
        return _unavailable("upstream_invalid_response")
    stats = attributes.get("last_analysis_stats")
    if not isinstance(stats, dict):
        return _unavailable("report_fields_unavailable")

    counts = {}
    for field in _COUNT_FIELDS:
        count = stats.get(field)
        if type(count) is not int or count < 0:
            return _unavailable("report_fields_unavailable")
        counts[field] = count

    if counts["malicious"] > 0:
        verdict = "malicious"
    elif counts["suspicious"] > 0:
        verdict = "suspicious"
    else:
        verdict = "no_detections"
    return {
        "provider": "virustotal",
        "status": "available",
        "verdict": verdict,
        "counts": counts,
        "checkedAt": _checked_at(),
        "reportUrl": _REPORT_URL.format(sha256),
    }


def _request_report(sha256, api_key):
    request = Request(
        _API_URL.format(sha256),
        headers={"accept": "application/json", "x-apikey": api_key},
        method="GET",
    )
    timeout = current_app.config["VIRUSTOTAL_REQUEST_TIMEOUT_DETIK"]
    try:
        with _urlopen_no_redirect(request, timeout=timeout) as response:
            status = response.getcode()
            if status == 404:
                return _result("not_found", checked_at=_checked_at())
            if status == 429:
                return _unavailable(
                    "upstream_rate_limited",
                    _retry_after_seconds(response.headers),
                )
            if status < 200 or status >= 300:
                return _unavailable("upstream_http_error")
            payload = response.read(_MAX_RESPONSE_BYTES + 1)
    except HTTPError as error:
        return _handle_http_error(error)
    except (TimeoutError, URLError, OSError):
        return _unavailable("upstream_timeout_or_network_error")

    if len(payload) > _MAX_RESPONSE_BYTES:
        return _unavailable("upstream_response_too_large")
    return _parse_report(payload, sha256)


def lookup_hash(sha256):
    """Lookup reputasi tanpa mengirim atau menerima byte file."""
    api_key = current_app.config.get("VIRUSTOTAL_API_KEY")
    if not isinstance(api_key, str):
        return _unavailable("not_configured")
    api_key = api_key.strip()
    if not api_key or any(ord(char) < 0x21 or ord(char) > 0x7E for char in api_key):
        return _unavailable("not_configured")

    cached = _cache_get(sha256)
    if cached is not None:
        return cached

    _reserve_global_lookup()
    result = _request_report(sha256, api_key)
    if result["status"] in ("available", "not_found"):
        _cache_put(sha256, result)
    return result
