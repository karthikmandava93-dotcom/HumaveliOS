import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { UserRole } from "@/types/domain";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const DATE_FORMATTER = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return DATE_FORMATTER.format(date);
}

export function formatRelativeTime(value: string | Date | null | undefined): string {
  if (!value) return "Never";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";

  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 10) return "Just now";
  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  const diffMinutes = Math.round(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}

export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined) return "Not rated";
  return `${Math.round(score)}`;
}

export function formatPercent(
  numerator: number,
  denominator: number,
  minSample = 5
): { label: string; lowData: boolean } {
  if (denominator === 0) return { label: "—", lowData: true };
  if (denominator < minSample) {
    return { label: "Not enough data", lowData: true };
  }
  const pct = Math.round((numerator / denominator) * 1000) / 10;
  return { label: `${pct}%`, lowData: false };
}

export function formatRoleLabel(role: UserRole | string): string {
  const map: Record<string, string> = {
    admin: "Admin",
    hr: "HR",
    manager: "Manager",
    employee: "Employee",
  };
  return map[role.toLowerCase()] ?? role;
}
