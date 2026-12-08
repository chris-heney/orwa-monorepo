/**
 * Pure helpers for the active-filters affordances (badge, chip strip, Clear).
 * Kept free of React so the counting / labelling rules are unit-testable.
 */
import type { ActiveFilterChip, ActiveFilterDescriber } from './manifest';

/** A filter value that constrains nothing (cleared search box, empty multi-select). */
export const isEmptyFilterValue = (value: unknown): boolean => {
  if (value === undefined || value === null || value === '') return true;
  if (Array.isArray(value)) return value.every(isEmptyFilterValue);
  if (typeof value === 'object') {
    const entries = Object.values(value as Record<string, unknown>);
    return entries.length === 0 || entries.every(isEmptyFilterValue);
  }
  return false;
};

/** Top-level filter keys that actually narrow the list, in insertion order. */
export const activeFilterKeys = (
  filterValues: Record<string, unknown> | undefined | null
): string[] =>
  Object.entries(filterValues ?? {})
    .filter(([, value]) => !isEmptyFilterValue(value))
    .map(([key]) => key);

/** `filterValues` without `key` (one chip's ×). */
export const withoutFilterKey = (
  filterValues: Record<string, unknown> | undefined | null,
  key: string
): Record<string, unknown> => {
  const next = { ...(filterValues ?? {}) };
  delete next[key];
  return next;
};

/** "payment_last_date" → "Payment Last Date"; "q" → "Search". */
export const humanizeFilterKey = (key: string): string => {
  if (key === 'q') return 'Search';
  if (key === '$or' || key === '$and') return 'Advanced';
  return key
    .replace(/[_.]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

const MAX_VALUE_CHARS = 40;

const truncate = (text: string) =>
  text.length > MAX_VALUE_CHARS ? `${text.slice(0, MAX_VALUE_CHARS - 1)}…` : text;

/** Best-effort readable value; complex operator objects collapse to nothing. */
export const summarizeFilterValue = (value: unknown): string | undefined => {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string' || typeof value === 'number') {
    return truncate(String(value));
  }
  if (Array.isArray(value)) {
    const parts = value
      .filter((v) => typeof v === 'string' || typeof v === 'number')
      .map(String);
    if (parts.length === value.length && parts.length > 0) {
      return truncate(parts.join(', '));
    }
    return `${value.length} selected`;
  }
  return undefined;
};

/** Chip for one key: the list's describer first, then the generic fallback. */
export const describeFilter = (
  key: string,
  value: unknown,
  all: Record<string, unknown>,
  describe?: ActiveFilterDescriber
): ActiveFilterChip => {
  const custom = describe?.(key, value, all);
  if (custom) return custom;
  return { label: humanizeFilterKey(key), value: summarizeFilterValue(value) };
};
