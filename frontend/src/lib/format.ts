import type { IndicatorType } from "../types";

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function formatType(value: IndicatorType): string {
  return value.replace(/_/g, " ").toUpperCase();
}

export function joinTagNames(tags: { name: string }[]): string[] {
  return tags.map((tag) => tag.name);
}

export function parseTagNames(input: string): string[] {
  return [...new Set(input.split(",").map((name) => name.trim().toLowerCase()).filter(Boolean))];
}
