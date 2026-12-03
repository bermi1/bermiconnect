"""Bermi Connect HTTP client built on urllib (no third-party dependencies)."""
import hashlib
import hmac
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from typing import Any, Dict, List, Optional, Sequence, Union

from . import errors

VERSION = "1.0.0"
DEFAULT_BASE_URL = "https://api.bermiconnect.co.tz/v1"


def _iso(v: Union[str, datetime, None]) -> Optional[str]:
    if v is None:
        return None
    if isinstance(v, datetime):
        return v.isoformat()
    return v


def _clean(d: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in d.items() if v is not None}


class _Http:
    def __init__(self, api_key: str, base_url: str, timeout: float, max_retries: int):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.max_retries = max_retries

    def request(self, method: str, path: str, body: Any = None, query: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        url = self.base_url + path
        if query:
            q = {k: v for k, v in query.items() if v is not None and v != ""}
            if q:
                url += "?" + urllib.parse.urlencode(q)
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Accept": "application/json",
            "User-Agent": f"bermi-connect-python/{VERSION}",
        }
        if data is not None:
            headers["Content-Type"] = "application/json"

        retries = self.max_retries if method == "GET" else 0
        attempt = 0
        while True:
            req = urllib.request.Request(url, data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                    raw = resp.read()
                    return json.loads(raw) if raw else {}
            except urllib.error.HTTPError as e:
                raw = e.read()
                status = e.code
                retry_after = e.headers.get("Retry-After") if e.headers else None
                if (status == 429 or status >= 500) and attempt < retries:
                    time.sleep(float(retry_after) if retry_after and retry_after.replace(".", "", 1).isdigit()
                               else min(0.25 * 2 ** attempt, 4))
                    attempt += 1
                    continue
                raise self._error(status, raw, retry_after)
            except (urllib.error.URLError, TimeoutError, OSError) as e:
                if attempt < retries:
                    time.sleep(min(0.25 * 2 ** attempt, 4))
                    attempt += 1
                    continue
                raise errors.ConnectionError(str(getattr(e, "reason", e)), "connection_error", 0)

    @staticmethod
    def _error(status: int, raw: bytes, retry_after: Optional[str]) -> errors.BermiError:
        try:
            payload = json.loads(raw) if raw else {}
        except ValueError:
            payload = {}
        err = payload.get("error") or {}
        code = err.get("code") or ("rate_limited" if status == 429 else "api_error")
        message = err.get("message") or f"HTTP {status}"
        details = err.get("details")
        cls = errors.BY_CODE.get(code) or errors.BY_STATUS.get(status) or errors.ApiError
        if cls is errors.RateLimitError:
            ra = float(retry_after) if retry_after and retry_after.replace(".", "", 1).isdigit() else None
            return errors.RateLimitError(message, code, status, details, ra)
        return cls(message, code, status, details)


class _Sms:
    def __init__(self, http: _Http):
        self._http = http

    def send(self, to: Union[str, Sequence[str]], message: str, sender_id: Optional[str] = None,
             reference: Optional[str] = None, schedule_at: Union[str, datetime, None] = None) -> Dict[str, Any]:
        """Send to one number or up to 1000. Returns {batch_id, messages, total_cost_tzs}."""
        if not isinstance(to, str):
            to = list(to)
        body = _clean({"to": to, "message": message, "sender_id": sender_id,
                       "reference": reference, "schedule_at": _iso(schedule_at)})
        return self._http.request("POST", "/sms/send", body)["data"]

    def get(self, message_id: str) -> Dict[str, Any]:
        return self._http.request("GET", "/sms/" + urllib.parse.quote(message_id, safe=""))["data"]

    def list(self, status: Optional[str] = None, from_: Union[str, datetime, None] = None,
             to: Union[str, datetime, None] = None, campaign_id: Optional[str] = None,
             page: Optional[int] = None, per_page: Optional[int] = None) -> Dict[str, Any]:
        """Returns {"data": [...messages], "meta": {page, per_page, total}}."""
        r = self._http.request("GET", "/sms", query={
            "status": status, "from": _iso(from_), "to": _iso(to), "campaign_id": campaign_id,
            "page": page, "per_page": per_page})
        return {"data": r.get("data", []), "meta": r.get("meta")}


class _Otp:
    def __init__(self, http: _Http):
        self._http = http

    def send(self, phone: str, sender_id: Optional[str] = None, length: Optional[int] = None,
             expires_in: Optional[int] = None, template: Optional[str] = None) -> Dict[str, Any]:
        body = _clean({"phone": phone, "sender_id": sender_id, "length": length,
                       "expires_in": expires_in, "template": template})
        return self._http.request("POST", "/otp/send", body)["data"]

    def verify(self, otp_id: str, code: str) -> bool:
        return bool(self._http.request("POST", "/otp/verify", {"otp_id": otp_id, "code": str(code)})["data"]["verified"])


class _Balance:
    def __init__(self, http: _Http):
        self._http = http

    def get(self) -> Dict[str, Any]:
        return self._http.request("GET", "/balance")["data"]


def verify_signature(raw_body: Union[bytes, str], signature_header: Optional[str], secret: str) -> bool:
    """Check `X-Bermi-Signature: sha256=<hex>` against the RAW request body (bytes as received)."""
    if not signature_header or not secret:
        return False
    if isinstance(raw_body, str):
        raw_body = raw_body.encode("utf-8")
    provided = re.sub(r"^sha256=", "", signature_header.strip(), flags=re.I).lower()
    expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(provided, expected)


class _SenderIds:
    def __init__(self, http: _Http):
        self._http = http

    def request(self, name: str, purpose: Optional[str] = None, sample_message: Optional[str] = None) -> Dict[str, Any]:
        """Ask for your own sender name (3-11 characters). It starts "pending" until approved."""
        return self._http.request("POST", "/sender-ids", _clean({"name": name, "purpose": purpose, "sample_message": sample_message}))["data"]

    def list(self, status: Optional[str] = None) -> List[Dict[str, Any]]:
        return self._http.request("GET", "/sender-ids", query={"status": status})["data"]

    def get(self, sender_id: str) -> Dict[str, Any]:
        return self._http.request("GET", "/sender-ids/" + urllib.parse.quote(sender_id, safe=""))["data"]


class _Wallet:
    def __init__(self, http: _Http):
        self._http = http

    def packages(self) -> Dict[str, Any]:
        return self._http.request("GET", "/wallet/packages")["data"]

    def quote(self, sms: int) -> Dict[str, Any]:
        return self._http.request("POST", "/wallet/quote", {"sms": sms})["data"]

    def buy(self, sms: int, method: str, phone: Optional[str] = None) -> Dict[str, Any]:
        """Start a purchase (method: mpesa, airtel, mixx, halopesa, tpesa, card). Poll payment(id) while "pending"."""
        return self._http.request("POST", "/wallet/buy", _clean({"sms": sms, "method": method, "phone": phone}))["data"]

    def payment(self, payment_id: str) -> Dict[str, Any]:
        return self._http.request("GET", "/wallet/payments/" + urllib.parse.quote(payment_id, safe=""))["data"]


class _Webhooks:
    verify_signature = staticmethod(verify_signature)
    verifySignature = staticmethod(verify_signature)


class BermiConnect:
    """
    client = BermiConnect("bc_live_...")
    client.sms.send(to="0712345678", message="Habari!")
    """

    def __init__(self, api_key: str, base_url: str = DEFAULT_BASE_URL, timeout: float = 30.0, max_retries: int = 2):
        if not api_key:
            raise ValueError("api_key is required")
        self._http = _Http(api_key, base_url, timeout, max_retries)
        self.test_mode = api_key.startswith("bc_test_")
        self.sms = _Sms(self._http)
        self.otp = _Otp(self._http)
        self.balance = _Balance(self._http)
        self.sender_ids = _SenderIds(self._http)
        self.wallet = _Wallet(self._http)
        self.webhooks = _Webhooks()


# ---------------------------------------------------------------- helpers

def normalize_phone(value: str, default_country: str = "255") -> Optional[str]:
    """Normalise 07xx / 06xx / 7xx / 2557xx / +2557xx to E.164. Returns None if invalid."""
    s = re.sub(r"[\s\-().]", "", str(value).strip())
    if s.startswith("00"):
        s = "+" + s[2:]
    if s.startswith("+"):
        return s if re.fullmatch(r"\+[1-9]\d{7,14}", s) else None
    if not s.isdigit():
        return None
    if s.startswith(default_country) and len(s) == len(default_country) + 9:
        return "+" + s
    if s.startswith("0") and len(s) == 10:
        return "+" + default_country + s[1:]
    if re.fullmatch(r"[67]\d{8}", s):
        return "+" + default_country + s
    return None


# Only plain ASCII is delivered: common symbols are replaced, accents stripped, anything else removed.
_REPLACE = {"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-",
            "\u2026": "...", "\u00a0": " ", "\t": " ", "\r": "", "\u2022": "-", "\u00d7": "x",
            "\u20ac": "EUR", "\u00a3": "GBP", "\u00df": "ss"}


def _plain(ch: str) -> bool:
    return ch == "\n" or " " <= ch <= "~"


def clean_text(text: str) -> Dict[str, Any]:
    """The text as it will be delivered (plain ASCII), plus the characters that were removed."""
    out, removed = [], []
    for ch in text:
        if _plain(ch):
            out.append(ch)
            continue
        rep = _REPLACE.get(ch)
        if rep is None:
            base = "".join(c for c in unicodedata.normalize("NFD", ch) if not unicodedata.combining(c))
            if base != ch and base and all(_plain(c) for c in base):
                rep = base
        if rep is None:
            if ch not in removed:
                removed.append(ch)
        else:
            out.append(rep)
    return {"text": "".join(out), "removed": removed}


def count_segments(text: str) -> Dict[str, Any]:
    """Count SMS the way the API bills: ceil(length / 160) on the cleaned plain-ASCII text, at least 1."""
    c = clean_text(text)
    n = len(c["text"])
    return {"encoding": "GSM7", "length": n, "segments": max(1, -(-n // 160)), "removed": c["removed"]}
