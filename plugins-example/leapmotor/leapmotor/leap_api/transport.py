"""HTTP transport for the Leapmotor API client."""

from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import socket
import ssl
import subprocess
import tempfile
from urllib.parse import urlsplit
from typing import Any

from .exceptions import LeapmotorApiError


# HomeLite-Änderung: Die Server-Prüfung ist nicht mehr abgeschaltet. Gilt das Zertifikat laut System-CAs,
# wird es normal geprüft. Sonst (eigene CA des Herstellers) wird der öffentliche Schlüssel beim ersten
# Kontakt gemerkt und danach erzwungen (--pinnedpubkey). Zurücksetzen: Datei gateway_pin.json löschen.
def _pin_file() -> Path:
    return Path(os.environ.get("LEAPMOTOR_PIN_FILE") or Path.home() / ".leapmotor_gateway_pin.json")


def _load_pins() -> dict[str, str]:
    try:
        return json.loads(_pin_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _save_pin(host: str, value: str) -> None:
    pins = _load_pins()
    pins[host] = value
    path = _pin_file()
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        json.dump(pins, handle)


def _server_pin(url: str, cert: tuple[str, str]) -> str:
    """SHA-256 of the server public key in curl's --pinnedpubkey format."""
    from cryptography import x509
    from cryptography.hazmat.primitives import serialization

    parts = urlsplit(url)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE  # only reads the key; nothing is sent over this connection
    context.load_cert_chain(cert[0], cert[1])
    with socket.create_connection((parts.hostname, parts.port or 443), timeout=15) as raw:
        with context.wrap_socket(raw, server_hostname=parts.hostname) as tls:
            der = tls.getpeercert(binary_form=True)
    spki = x509.load_der_x509_certificate(der).public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return "sha256//" + base64.b64encode(hashlib.sha256(spki).digest()).decode()


def _quote(value: str) -> str:
    escaped = value.replace("\\", "\\\\").replace('"', '\\"').replace("\r", "\\r").replace("\n", "\\n")
    return f'"{escaped}"'


class CurlTransport:
    """Synchronous curl-based transport matching the verified app client path."""

    def __init__(self, base_url: str) -> None:
        self.base_url = base_url.rstrip("/")

    def post(
        self,
        *,
        path: str,
        headers: dict[str, str],
        data: str,
        cert: tuple[str, str],
    ) -> dict[str, Any]:
        """Send a POST request and return status, body text, and raw headers."""
        response = self._post(path=path, headers=headers, data=data, cert=cert)
        return {
            "status_code": response["status_code"],
            "body": response["body"].decode("utf-8", errors="replace"),
            "headers": response["headers"],
        }

    def post_binary(
        self,
        *,
        path: str,
        headers: dict[str, str],
        data: str,
        cert: tuple[str, str],
    ) -> dict[str, Any]:
        """Send a POST request and return status, body bytes, and raw headers."""
        return self._post(path=path, headers=headers, data=data, cert=cert)

    def _run(self, cmd: list[str], config: str, url: str, cert: tuple[str, str]) -> subprocess.CompletedProcess:
        host = urlsplit(url).netloc
        pin = _load_pins().get(host)
        if pin in (None, "ca"):
            result = subprocess.run(cmd, input=config, capture_output=True, text=True, check=False)
            # 60/51: certificate not trusted / name mismatch - nothing has been sent at that point
            if result.returncode not in (51, 60) or pin == "ca":
                if result.returncode == 0 and pin is None:
                    _save_pin(host, "ca")
                return result
            try:
                pin = _server_pin(url, cert)
            except (OSError, ValueError) as exc:
                raise LeapmotorApiError(f"could not read server certificate: {exc}") from exc
            _save_pin(host, pin)
        result = subprocess.run(
            cmd + ["--insecure", "--pinnedpubkey", pin], input=config, capture_output=True, text=True, check=False
        )
        if result.returncode == 90:
            raise LeapmotorApiError(
                f"server key of {host} changed - connection refused. If the vendor renewed it, delete {_pin_file()}"
            )
        return result

    def _post(
        self,
        *,
        path: str,
        headers: dict[str, str],
        data: str,
        cert: tuple[str, str],
    ) -> dict[str, Any]:
        url = f"{self.base_url}/{path.lstrip('/')}"
        with tempfile.NamedTemporaryFile() as header_file, tempfile.NamedTemporaryFile() as body_file:
            cmd = [
                "curl",
                "--silent",
                "--show-error",
                "-X",
                "POST",
                url,
                "-D",
                header_file.name,
                "-o",
                body_file.name,
                "--cert",
                cert[0],
                "--key",
                cert[1],
                "--config",
                "-",
            ]
            # headers and body go through stdin so that tokens and passwords never show up in `ps`
            lines = [f"header = {_quote(f'{key}: {value}')}" for key, value in headers.items()]
            lines.append(f"data-raw = {_quote(data)}")
            result = self._run(cmd, "\n".join(lines) + "\n", url, cert)
            body_bytes = Path(body_file.name).read_bytes()
            header_text = Path(header_file.name).read_text(encoding="utf-8", errors="replace")
            if result.returncode != 0:
                raise LeapmotorApiError(f"curl request failed: {result.stderr.strip()}")

        return {
            "status_code": _status_code_from_headers(header_text),
            "body": body_bytes,
            "headers": header_text,
        }


def _status_code_from_headers(header_text: str) -> int:
    """Return the last HTTP status code reported by curl."""
    status_code = 0
    for line in header_text.splitlines():
        if line.startswith("HTTP/"):
            parts = line.split()
            if len(parts) >= 2 and parts[1].isdigit():
                status_code = int(parts[1])
    return status_code
