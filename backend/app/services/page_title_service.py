"""Look up a web page's title through Jina Reader and turn it into a tag name.

The URLs handled here are usually hostile, so this server never contacts them,
not even to resolve the host name: Jina Reader opens the page and the site sees
Jina's address. There is deliberately no direct fallback when Jina fails.
"""

from __future__ import annotations

import http.client
import ipaddress
import json
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from app.schemas import MAX_TAG_NAME_LENGTH
from app.services.classifier import classify_indicator
from app.services.tag_service import normalize_tag_name

READER_URL = "https://r.jina.ai/"
TIMEOUT_SECONDS = 20
# The reply also carries the page text, which is not used.
MAX_REPLY_BYTES = 10 * 1024 * 1024
HTML_TYPES = ("text/html", "application/xhtml+xml")


class PageTitleError(Exception):
    """The page could not be read; the message is shown to the user."""


def fetch_title_tag(value: str) -> str | None:
    """Return the page title as a tag name, or None when there is no title to use."""
    classified = classify_indicator(value)
    if classified.type != "url" or classified.extracted["scheme"] not in {"http", "https"}:
        return None
    if not is_public_host(str(classified.extracted["host"])):
        raise PageTitleError("Private and local addresses are not sent to Jina Reader")

    page = _read_page(_without_credentials(classified.normalized_value))
    status = page.get("httpStatus")
    if isinstance(status, int) and status >= 400:
        # An error page's title describes the error, not the site.
        raise PageTitleError(f"The page returned HTTP {status}")

    headers = page.get("responseHeaders")
    content_type = headers.get("content-type") if isinstance(headers, dict) else None
    if isinstance(content_type, str) and not content_type.lower().startswith(HTML_TYPES):
        return None
    title = page.get("title")
    return title_to_tag(title) if isinstance(title, str) else None


def title_to_tag(title: str) -> str | None:
    printable = "".join(char if char.isprintable() else " " for char in title)
    # Tags are entered as a comma-separated list, so a comma cannot be part of one.
    name = normalize_tag_name(" ".join(printable.replace(",", " ").split()))
    return name[:MAX_TAG_NAME_LENGTH].strip() or None


def is_public_host(host: str) -> bool:
    """Judge by the name alone; resolving it here would reveal the lookup."""
    name = host.lower().rstrip(".")
    try:
        address = ipaddress.ip_address(name.partition("%")[0])
    except ValueError:
        return "." in name and not name.endswith((".localhost", ".local", ".internal", ".lan"))
    mapped = getattr(address, "ipv4_mapped", None)
    return (mapped or address).is_global


def _without_credentials(url: str) -> str:
    parsed = urlsplit(url)
    return parsed._replace(netloc=parsed.netloc.rpartition("@")[2]).geturl()


def _read_page(url: str) -> dict[str, object]:
    request = Request(
        READER_URL,
        data=json.dumps({"url": url}).encode(),
        headers={"Accept": "application/json", "Content-Type": "application/json", "User-Agent": "Mozilla/5.0"},
    )
    try:
        with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            reply = json.loads(response.read(MAX_REPLY_BYTES))
    except HTTPError as error:
        with error:
            raise PageTitleError(_describe_reader_error(error)) from error
    except TimeoutError as error:
        raise PageTitleError("The page did not respond in time") from error
    except (OSError, http.client.HTTPException) as error:
        raise PageTitleError("Could not connect to Jina Reader") from error
    except ValueError as error:
        raise PageTitleError("Jina Reader sent an unreadable reply") from error

    page = reply.get("data") if isinstance(reply, dict) else None
    if not isinstance(page, dict):
        raise PageTitleError("Jina Reader sent an unreadable reply")
    return page


def _describe_reader_error(error: HTTPError) -> str:
    if error.code == 429:
        return "Jina Reader's rate limit was reached; try again in a minute"
    try:
        message = json.loads(error.read(64 * 1024)).get("message")
    except (OSError, http.client.HTTPException, ValueError, AttributeError):
        message = None
    if isinstance(message, str) and message.strip():
        return f"Jina Reader: {' '.join(message.split())[:200].rstrip('.')}"
    return f"Jina Reader returned HTTP {error.code}"
