from __future__ import annotations


ACTION_MAP: dict[str, list[str]] = {
    "ipv4": [
        "Check ASN, RDNS, and hosting provider context.",
        "Pivot to passive DNS and related domains.",
        "Review reputation history and recent abuse reports.",
    ],
    "ipv6": [
        "Check ASN ownership and address range usage.",
        "Review reverse DNS and exposed services.",
        "Look for adjacent indicators tied to the same provider.",
    ],
    "domain": [
        "Review NS, MX, and A/AAAA records.",
        "Check registration details and age.",
        "Look for typo-similar or infrastructure-adjacent domains.",
    ],
    "url": [
        "Validate whether the URL uses a shortener or redirect chain.",
        "Inspect host, path, and query string for suspicious patterns.",
        "Pivot to the parent domain and related paths.",
    ],
    "hash_md5": [
        "Confirm sample provenance and collection source.",
        "Look for related hashes, filenames, and families.",
        "Check whether the sample maps to an existing campaign.",
    ],
    "hash_sha1": [
        "Confirm sample provenance and collection source.",
        "Look for related hashes, filenames, and families.",
        "Check whether the sample maps to an existing campaign.",
    ],
    "hash_sha256": [
        "Confirm sample provenance and collection source.",
        "Look for related hashes, filenames, and families.",
        "Check whether the sample maps to an existing campaign.",
    ],
    "email": [
        "Review domain reputation, MX records, and registration age.",
        "Check whether the local part impersonates a known identity.",
        "Pivot to other indicators using the same domain.",
    ],
    "x_account": [
        "Check account creation timing and profile consistency.",
        "Review posting cadence and linked accounts.",
        "Look for reused handles across platforms.",
    ],
    "package_candidate": [
        "Review maintainer history and recent publish timing.",
        "Inspect dependency tree and install scripts.",
        "Compare the name against likely typosquat targets.",
    ],
    "unknown": [
        "Confirm whether the string contains multiple indicators.",
        "Check for embedded domains, handles, hashes, or package names.",
        "Add memo context before deeper pivots.",
    ],
}


def build_recommended_actions(indicator_type: str) -> list[str]:
    return ACTION_MAP.get(indicator_type, ACTION_MAP["unknown"])
