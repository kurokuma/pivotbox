const TAG_RECOMMENDATIONS: Record<string, string[]> = {
  phishing: [
    "Group lure URLs, sender domains, and payload hosts under the same tag for faster pivots.",
    "Use separate campaign tags when multiple phishing clusters overlap in one inbox.",
  ],
  malware: [
    "Tag hashes, delivery URLs, and C2 infrastructure together to keep the malware trail connected.",
    "Split loader and payload tags when one sample chain expands into multiple IOC sets.",
  ],
  infra: [
    "Use infra tags to cluster IPs, domains, and URL paths that belong to one footprint.",
    "Add provider or ASN tags when infrastructure pivots start to grow.",
  ],
  package: [
    "Tag package names, maintainer handles, and download URLs together for supply-chain pivots.",
  ],
  osint: [
    "Tag social accounts, handles, and linked domains together before deeper enrichment.",
  ],
  needs_review: [
    "Use review tags as a lightweight queue for IOC that need a second pass.",
  ],
};

export function getTagRecommendations(tags: string[]): string[] {
  const normalized = tags.map((tag) => tag.trim().toLowerCase());
  const recommendations = normalized.flatMap((tag) => TAG_RECOMMENDATIONS[tag] ?? []);
  if (recommendations.length > 0) {
    return Array.from(new Set(recommendations));
  }
  return [
    "Use tags to group IOC by campaign, infrastructure, actor, or review state.",
    "Prefer short reusable tags so History filters become useful across IPs, domains, URLs, and hashes.",
  ];
}
