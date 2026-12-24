from __future__ import annotations

import ipaddress
import re
from dataclasses import dataclass
from urllib.parse import parse_qsl, urlparse

from app.schemas import IndicatorType

HASH_RE = re.compile(r"^[A-Fa-f0-9]+$")
DOMAIN_RE = re.compile(
    r"^(?=.{1,253}$)(?!-)(?:[a-zA-Z0-9-]{1,63}\.)+[A-Za-z]{2,63}$"
)
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
X_ACCOUNT_RE = re.compile(r"^@[A-Za-z0-9_]{1,15}$")
PACKAGE_RE = re.compile(r"^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]{0,213}$")
# `npm:lodash` names a package outright, so any valid name is accepted after it.
PACKAGE_PREFIX_RE = re.compile(r"^(?P<manager>npm|pypi|gem|cargo|nuget):(?P<name>.+)$", re.IGNORECASE)
PACKAGE_SEPARATOR_RE = re.compile(r"[a-z0-9][._-]+[a-z0-9]")
# `38.76.183.195http` or `134.199.252` is a mangled address, not a package.
IP_FRAGMENT_RE = re.compile(r"^\d{1,3}(?:\.\d{1,3}){2}")
DOMAIN_WITH_PORT_RE = re.compile(r"^(?P<host>[^:/\s]+):(?P<port>\d{1,5})$")
IPV4_WITH_PORT_RE = re.compile(r"^(?P<host>(?:\d{1,3}\.){3}\d{1,3}):(?P<port>\d{1,5})$")
DEFANG_LITERAL_REPLACEMENTS: tuple[tuple[str, str], ...] = (
    ("[.]", "."),
    ("(.)", "."),
    ("{.}", "."),
    ("[:]", ":"),
    ("(:)", ":"),
    ("{:}", ":"),
    ("[://]", "://"),
    ("(://)", "://"),
    ("{://}", "://"),
    ("[@]", "@"),
    ("(@)", "@"),
    ("{@}", "@"),
)


@dataclass
class ClassifiedIndicator:
    raw_value: str
    normalized_value: str
    type: IndicatorType
    extracted: dict[str, object]


def classify_indicator(value: str) -> ClassifiedIndicator:
    raw_value = value
    trimmed = value.strip()
    normalized = refang_indicator(trimmed)

    parsed_url = _parse_url(normalized)
    if parsed_url is not None:
        return ClassifiedIndicator(
            raw_value=raw_value,
            normalized_value=parsed_url["normalized_value"],
            type="url",
            extracted=parsed_url["extracted"],
        )

    ip = _parse_ip(normalized)
    if ip is not None:
        return ip

    ip_with_port = _parse_ip_with_port(normalized)
    if ip_with_port is not None:
        return ip_with_port

    if EMAIL_RE.fullmatch(normalized):
        local, _, domain = normalized.partition("@")
        return ClassifiedIndicator(
            raw_value=raw_value,
            normalized_value=normalized.lower(),
            type="email",
            extracted={"local_part": local, "domain": domain.lower()},
        )

    if X_ACCOUNT_RE.fullmatch(normalized):
        account = normalized[1:]
        return ClassifiedIndicator(
            raw_value=raw_value,
            normalized_value=f"@{account.lower()}",
            type="x_account",
            extracted={"handle": account.lower()},
        )

    hash_type = _parse_hash(normalized)
    if hash_type is not None:
        return ClassifiedIndicator(
            raw_value=raw_value,
            normalized_value=normalized.lower(),
            type=hash_type,
            extracted={"length": len(normalized)},
        )

    domain = _parse_domain(raw_value, normalized)
    if domain is not None:
        return domain

    package = _parse_package(raw_value, normalized)
    if package is not None:
        return package

    return ClassifiedIndicator(
        raw_value=raw_value,
        normalized_value=normalized,
        type="unknown",
        extracted={"length": len(normalized)},
    )


def refang_indicator(value: str) -> str:
    refanged = value.strip()
    refanged = re.sub(r"^hxxps://", "https://", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"^hxxp://", "http://", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"^fxps://", "ftps://", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"^fxp://", "ftp://", refanged, flags=re.IGNORECASE)

    for source, target in DEFANG_LITERAL_REPLACEMENTS:
        refanged = refanged.replace(source, target)

    refanged = re.sub(r"\\\.", ".", refanged)
    refanged = re.sub(r"\[\s*dot\s*\]", ".", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\(\s*dot\s*\)", ".", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\{\s*dot\s*\}", ".", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"[\[\(\{]\s*\.", ".", refanged)
    refanged = re.sub(r"\.\s*[\]\)\}]", ".", refanged)
    refanged = re.sub(r"\[\s*:\s*\]", ":", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\(\s*:\s*\)", ":", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\{\s*:\s*\}", ":", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\[\s*at\s*\]", "@", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\(\s*at\s*\)", "@", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\{\s*at\s*\}", "@", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\[\s*slash\s*\]", "/", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\(\s*slash\s*\)", "/", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"\{\s*slash\s*\}", "/", refanged, flags=re.IGNORECASE)
    refanged = re.sub(r"(?i)hxxps?(?=://)", lambda match: "https" if match.group(0).lower() == "hxxps" else "http", refanged)
    refanged = re.sub(r"(?i)\[\s*://\s*\]", "://", refanged)
    refanged = re.sub(r"(?i)\(\s*://\s*\)", "://", refanged)
    refanged = re.sub(r"(?i)\{\s*://\s*\}", "://", refanged)
    return refanged


def _parse_url(value: str) -> dict[str, object] | None:
    if any(character in value for character in "\r\n\t"):
        return None

    try:
        # Checked first: urlparse reads the host of `example.com:8080/a` as a scheme.
        parsed = urlparse(f"http://{value}" if _looks_like_schemeless_url(value) else value)
        if not parsed.scheme or not parsed.hostname:
            return None
        port = parsed.port
    except ValueError:
        return None

    # Host names are case-insensitive; credentials, path and query are not.
    credentials, separator, host_and_port = parsed.netloc.rpartition("@")
    parsed = parsed._replace(netloc=f"{credentials}{separator}{host_and_port.lower()}")

    query_items = [{"key": key, "value": val} for key, val in parse_qsl(parsed.query, keep_blank_values=True)]
    return {
        "normalized_value": parsed.geturl(),
        "extracted": {
            "scheme": parsed.scheme,
            "host": parsed.hostname,
            "port": port,
            "path": parsed.path or "/",
            "query": parsed.query,
            "query_items": query_items,
            "fragment": parsed.fragment,
        },
    }


def _looks_like_schemeless_url(value: str) -> bool:
    if "/" not in value:
        return False

    host_candidate = value.split("/", maxsplit=1)[0]
    if not host_candidate or " " in host_candidate:
        return False

    if _parse_ip(host_candidate) is not None:
        return True
    if _parse_ip_with_port(host_candidate) is not None:
        return True
    return _parse_domain(host_candidate, host_candidate) is not None


def _parse_domain(raw_value: str, value: str) -> ClassifiedIndicator | None:
    host = value
    port = None
    matched = DOMAIN_WITH_PORT_RE.fullmatch(value)
    if matched is not None:
        host = matched.group("host")
        port = int(matched.group("port"))
        if port < 1 or port > 65535:
            return None

    host = host.lower().removesuffix(".")
    if not DOMAIN_RE.fullmatch(host):
        return None

    parts = host.split(".")
    extracted: dict[str, object] = {"labels": parts[:-1], "tld": parts[-1], "label_count": len(parts)}
    if port is not None:
        extracted["port"] = port
    return ClassifiedIndicator(raw_value=raw_value, normalized_value=host, type="domain", extracted=extracted)


def _parse_package(raw_value: str, value: str) -> ClassifiedIndicator | None:
    prefixed = PACKAGE_PREFIX_RE.fullmatch(value)
    name = prefixed.group("name").lower() if prefixed is not None else value
    if not PACKAGE_RE.fullmatch(name):
        return None

    if prefixed is not None:
        package_manager = prefixed.group("manager").lower()
    elif name.startswith("@"):
        package_manager = "npm"
    elif PACKAGE_SEPARATOR_RE.search(name) and re.search(r"[a-z]", name) and not IP_FRAGMENT_RE.match(name):
        package_manager = "unknown"
    else:
        # A lone word such as `hello` says nothing about being a package.
        return None

    return ClassifiedIndicator(
        raw_value=raw_value,
        normalized_value=name,
        type="package_candidate",
        extracted={"package_manager_hint": package_manager, "length": len(name)},
    )


def _parse_ip(value: str) -> ClassifiedIndicator | None:
    try:
        parsed = ipaddress.ip_address(value)
    except ValueError:
        return None

    extracted = {
        "version": parsed.version,
        "is_private": parsed.is_private,
        "is_global": parsed.is_global,
        "is_multicast": parsed.is_multicast,
        "compressed": parsed.compressed,
    }
    indicator_type: IndicatorType = "ipv4" if parsed.version == 4 else "ipv6"
    return ClassifiedIndicator(raw_value=value, normalized_value=parsed.compressed, type=indicator_type, extracted=extracted)


def _parse_ip_with_port(value: str) -> ClassifiedIndicator | None:
    matched = IPV4_WITH_PORT_RE.fullmatch(value)
    if matched is None:
        return None

    try:
        parsed = ipaddress.ip_address(matched.group("host"))
    except ValueError:
        return None

    port = int(matched.group("port"))
    if parsed.version != 4 or port < 1 or port > 65535:
        return None

    extracted = {
        "version": parsed.version,
        "is_private": parsed.is_private,
        "is_global": parsed.is_global,
        "is_multicast": parsed.is_multicast,
        "compressed": parsed.compressed,
        "port": port,
    }
    return ClassifiedIndicator(raw_value=value, normalized_value=parsed.compressed, type="ipv4", extracted=extracted)


def _parse_hash(value: str) -> IndicatorType | None:
    if not HASH_RE.fullmatch(value):
        return None
    length = len(value)
    if length == 32:
        return "hash_md5"
    if length == 40:
        return "hash_sha1"
    if length == 64:
        return "hash_sha256"
    return None
