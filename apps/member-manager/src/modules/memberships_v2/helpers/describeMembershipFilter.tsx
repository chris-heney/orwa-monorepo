import React from 'react';
import { useGetList } from 'react-admin';
import type { ActiveFilterChip, ActiveFilterDescriber } from '../../../framework/manifest';
import { MEMBERSHIP_EXPIRATION_FIELD } from '@orwa/membership-status';
import { readContactTitleFilter } from '../watersystem/components/ContactTitleFilter';

/** Date-range fields offered by the Water Systems / Associates Filters drawers. */
const DATE_FIELD_LABELS: Record<string, string> = {
  payment_last_date: 'Payment Last Date',
  payment_previous_date: 'Payment Previous Date',
  application_date: 'Application Date',
  directory_sent_date: 'Directory Sent Date',
};

const BOOLEAN_LABELS: Record<string, string> = {
  funding: 'RD Funded',
  orwaag: 'ORWAAG Member',
  workmans_comp: "Workman's Comp",
  directory_mailed: 'Mailed',
};

/** "2025-01-31" → "01/31/2025" without timezone drift. */
const usDate = (iso: unknown): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : String(iso ?? '');
};

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value == null || value === '' ? [] : [value];

/** Associate membership level names for the selected ids (documentIds). */
const MembershipLevelNames = ({ ids }: { ids: unknown[] }) => {
  // Same query the Associates Filters drawer runs → served from cache.
  const { data } = useGetList('memberships', {
    pagination: { page: 1, perPage: 100 },
    sort: { field: 'name', order: 'ASC' },
  });
  const names = ids.map((id) => {
    const match = data?.find(
      (m) => String(m.id) === String(id) || String(m.entityId) === String(id)
    );
    return match?.name ?? String(id);
  });
  return <>{names.join(', ')}</>;
};

/**
 * Chips for the Water Systems + Associates filter drawers. Mirrors the labels
 * the drawer sections use, so the strip reads like the drawer it came from.
 */
export const describeMembershipFilter: ActiveFilterDescriber = (
  key,
  value
): ActiveFilterChip | null => {
  if (key === 'q') return { label: 'Search', value: `“${String(value)}”` };

  // Member Status (one shared definition, `@orwa/membership-status`).
  if (key === MEMBERSHIP_EXPIRATION_FIELD) {
    const range = (value ?? {}) as { $gt?: string; $lte?: string };
    if (range.$gt && range.$lte) {
      return { label: 'Member Status', value: `Expiring by ${usDate(range.$lte)}` };
    }
    if (range.$gt) return { label: 'Member Status', value: 'Member' };
    return { label: 'Member Status', value: 'Custom' };
  }
  if (key === '$or') {
    const text = JSON.stringify(value ?? '');
    if (text.includes(MEMBERSHIP_EXPIRATION_FIELD)) {
      return { label: 'Member Status', value: 'Non Member' };
    }
    return null;
  }

  if (DATE_FIELD_LABELS[key]) {
    const between = (value as { $between?: unknown[] } | undefined)?.$between;
    if (Array.isArray(between) && between.length === 2) {
      return {
        label: DATE_FIELD_LABELS[key],
        value: `${usDate(between[0])} – ${usDate(between[1])}`,
      };
    }
    return { label: DATE_FIELD_LABELS[key] };
  }

  if (BOOLEAN_LABELS[key] && typeof value === 'boolean') {
    return { label: BOOLEAN_LABELS[key], value: value ? 'Yes' : 'No' };
  }

  if (key === 'contacts') {
    const titles = readContactTitleFilter({ contacts: value });
    if (titles.length) return { label: 'Contact Title', value: titles.join(', ') };
    return { label: 'Contacts' };
  }

  if (key === 'region') {
    return { label: 'Region', value: asArray(value).map(String).join(', ') };
  }

  if (key === 'membership') {
    const ids = asArray(value);
    return { label: 'Level', value: <MembershipLevelNames ids={ids} /> };
  }

  return null;
};

export default describeMembershipFilter;
