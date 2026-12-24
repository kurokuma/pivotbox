from __future__ import annotations

from urllib.parse import quote

from app.schemas import ExternalLink
from app.services.classifier import classify_indicator


def build_hunt_link(value: str) -> ExternalLink:
    return ExternalLink(label="Hunt", url=f"https://hunting.abuse.ch/hunt/{quote(value, safe='')}/")


def build_links(indicator_type: str, normalized_value: str, extracted: dict[str, object]) -> list[ExternalLink]:
    encoded = quote(normalized_value, safe="")

    if indicator_type in {"ipv4", "ipv6"}:
        return [
            ExternalLink(label="Shodan", url=f"https://www.shodan.io/host/{encoded}"),
            ExternalLink(label="Censys", url=f"https://platform.censys.io/hosts/{encoded}"),
            ExternalLink(label="VirusTotal", url=f"https://www.virustotal.com/gui/ip-address/{encoded}"),
            ExternalLink(label="AbuseIPDB", url=f"https://www.abuseipdb.com/check/{encoded}"),
            build_hunt_link(normalized_value),
        ]

    if indicator_type == "domain":
        return [
            ExternalLink(label="VirusTotal", url=f"https://www.virustotal.com/gui/domain/{encoded}"),
            ExternalLink(label="urlscan", url=f"https://urlscan.io/domain/{encoded}"),
            ExternalLink(label="SecurityTrails", url=f"https://securitytrails.com/domain/{encoded}"),
            ExternalLink(label="Whois", url=f"https://www.whois.com/whois/{encoded}"),
            build_hunt_link(normalized_value),
        ]

    if indicator_type == "url":
        host = str(extracted.get("host", ""))
        encoded_host = quote(host, safe="")
        host_indicator = classify_indicator(host) if host else None
        if host_indicator is not None and host_indicator.type in {"ipv4", "ipv6"}:
            encoded_host_indicator = quote(host_indicator.normalized_value, safe="")
            vt_url = f"https://www.virustotal.com/gui/ip-address/{encoded_host_indicator}"
            host_links = [ExternalLink(label="Shodan", url=f"https://www.shodan.io/host/{encoded_host_indicator}")]
        elif host_indicator is not None and host_indicator.type == "domain":
            vt_url = f"https://www.virustotal.com/gui/domain/{quote(host_indicator.normalized_value, safe='')}"
            host_links = []
        else:
            vt_url = f"https://www.virustotal.com/gui/search/{encoded_host}"
            host_links = []
        hunt_value = host_indicator.normalized_value if host_indicator is not None else host

        return [
            *host_links,
            ExternalLink(label="VirusTotal", url=vt_url),
            ExternalLink(label="urlscan", url=f"https://urlscan.io/domain/{encoded_host}" if encoded_host else "https://urlscan.io/"),
            ExternalLink(label="SecurityTrails", url=f"https://securitytrails.com/domain/{encoded_host}"),
            ExternalLink(label="Whois", url=f"https://www.whois.com/whois/{encoded_host}"),
            build_hunt_link(hunt_value) if hunt_value else ExternalLink(label="Hunt", url="https://hunting.abuse.ch/hunt/"),
        ]

    if indicator_type in {"hash_md5", "hash_sha1", "hash_sha256"}:
        return [
            ExternalLink(label="VirusTotal", url=f"https://www.virustotal.com/gui/file/{encoded}"),
            ExternalLink(label="MalwareBazaar", url=f"https://bazaar.abuse.ch/sample/{encoded}/"),
            ExternalLink(label="ANY.RUN", url=f"https://app.any.run/submissions/#search/{encoded}"),
            build_hunt_link(normalized_value),
        ]

    if indicator_type == "package_candidate":
        package = normalized_value
        cleaned = package[1:] if package.startswith("@") else package
        return [
            ExternalLink(label="npm", url=f"https://www.npmjs.com/package/{quote(package, safe='@/')}"),
            ExternalLink(label="PyPI", url=f"https://pypi.org/project/{quote(cleaned, safe='')}"),
            ExternalLink(label="Socket", url=f"https://socket.dev/{quote(package, safe='@/')}"),
            ExternalLink(label="Snyk", url=f"https://security.snyk.io/package/{quote(cleaned, safe='')}"),
        ]

    if indicator_type == "x_account":
        handle = normalized_value[1:] if normalized_value.startswith("@") else normalized_value
        return [ExternalLink(label="X Profile", url=f"https://x.com/{quote(handle, safe='')}")]

    if indicator_type == "email":
        domain = normalized_value.split("@", maxsplit=1)[1]
        return [
            ExternalLink(label="Whois", url=f"https://www.whois.com/whois/{quote(domain, safe='')}"),
            ExternalLink(label="VirusTotal Domain", url=f"https://www.virustotal.com/gui/domain/{quote(domain, safe='')}"),
        ]

    return []
