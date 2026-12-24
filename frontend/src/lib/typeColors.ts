// One hue per indicator type, shared by the graphs and the charts so a colour
// always means the same thing.
export const TYPE_COLORS: Record<string, string> = {
  url: "#5a9fd4",
  ipv4: "#5fae7f",
  ipv6: "#4d8f96",
  domain: "#d69a44",
  hash_sha256: "#9b84c4",
  hash_sha1: "#8674ad",
  hash_md5: "#7a6a9c",
  email: "#c47f9b",
  x_account: "#6f96c9",
  package_candidate: "#b08a5c",
  unknown: "#7b8494",
};

export const FALLBACK_COLOR = "#5b6472";

export function typeColor(type: string): string {
  return TYPE_COLORS[type] ?? FALLBACK_COLOR;
}
