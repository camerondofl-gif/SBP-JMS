import type { DependencyType, TaskDependency } from "@/types";

const VALID_TYPES: DependencyType[] = ["FS", "SS", "FF", "SF"];

export interface ParsedShortcode {
  rowNum: number;
  type: DependencyType;
}

/**
 * Parse a predecessor shortcode string like "3FS,5FF" or "2" (defaults to FS).
 * Returns an array of parsed entries; invalid entries are silently skipped.
 */
export function parseShortcodes(value: string): ParsedShortcode[] {
  if (!value.trim()) return [];
  return value
    .split(",")
    .map((part) => part.trim().toUpperCase())
    .flatMap((part) => {
      // Match: optional digits, then optional type suffix (2 chars)
      const match = part.match(/^(\d+)(FS|SS|FF|SF)?$/);
      if (!match) return [];
      const rowNum = parseInt(match[1], 10);
      const type = (match[2] as DependencyType | undefined) ?? "FS";
      if (isNaN(rowNum) || rowNum < 1) return [];
      return [{ rowNum, type }];
    });
}

/**
 * Format task dependencies into a shortcode string like "3FS,5FF".
 * rowNumberMap maps task id → 1-based row number in display order.
 */
export function formatShortcodes(
  deps: TaskDependency[],
  rowNumberMap: Map<number, number>
): string {
  return deps
    .map((d) => {
      const num = rowNumberMap.get(d.dependsOnId);
      if (num === undefined) return null;
      const type = VALID_TYPES.includes(d.dependencyType) ? d.dependencyType : "FS";
      // Only show type suffix if not the default FS
      return type === "FS" ? String(num) : `${num}${type}`;
    })
    .filter((s): s is string => s !== null)
    .join(",");
}
