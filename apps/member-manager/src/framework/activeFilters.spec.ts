import { describe, expect, it } from 'vitest';
import {
  activeFilterKeys,
  describeFilter,
  humanizeFilterKey,
  isEmptyFilterValue,
  summarizeFilterValue,
  withoutFilterKey,
} from './activeFilters';

describe('activeFilters helpers', () => {
  it('ignores values that constrain nothing', () => {
    expect(isEmptyFilterValue('')).toBe(true);
    expect(isEmptyFilterValue([])).toBe(true);
    expect(isEmptyFilterValue({})).toBe(true);
    expect(isEmptyFilterValue({ title: { $in: [] } })).toBe(true);
    expect(isEmptyFilterValue(false)).toBe(false);
    expect(isEmptyFilterValue(0)).toBe(false);
  });

  it('counts only narrowing keys', () => {
    expect(
      activeFilterKeys({ q: '', region: ['Region 1'], funding: false, membership: [] })
    ).toEqual(['region', 'funding']);
    expect(activeFilterKeys(undefined)).toEqual([]);
  });

  it('removes one key without mutating', () => {
    const f = { a: 1, b: 2 };
    expect(withoutFilterKey(f, 'a')).toEqual({ b: 2 });
    expect(f).toEqual({ a: 1, b: 2 });
  });

  it('labels and summarizes generically', () => {
    expect(humanizeFilterKey('q')).toBe('Search');
    expect(humanizeFilterKey('payment_last_date')).toBe('Payment Last Date');
    expect(summarizeFilterValue(true)).toBe('Yes');
    expect(summarizeFilterValue(['Region 1', 'Region 2'])).toBe('Region 1, Region 2');
    expect(summarizeFilterValue({ $gt: '2026-01-01' })).toBeUndefined();
  });

  it('prefers the list describer and falls back when it returns null', () => {
    const describe = (key: string) => (key === 'x' ? { label: 'Custom' } : null);
    expect(describeFilter('x', 1, {}, describe)).toEqual({ label: 'Custom' });
    expect(describeFilter('region', 'Region 1', {}, describe)).toEqual({
      label: 'Region',
      value: 'Region 1',
    });
  });
});
