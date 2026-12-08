import React, { useCallback, useContext, useMemo } from 'react';
import { Badge, Box, Button, Chip, IconButton, Tooltip, Typography } from '@mui/material';
import { alpha, Theme } from '@mui/material/styles';
import FilterAltIcon from '@mui/icons-material/FilterAlt';
import FilterAltOffIcon from '@mui/icons-material/FilterAltOff';
import { ListContext } from 'react-admin';
import type { ActiveFilterDescriber, ListManifest } from './manifest';
import { usePageManifestOptional } from './PageContext';
import { usePageValue } from './PageLocalState';
import { activeFilterKeys, describeFilter, withoutFilterKey } from './activeFilters';

/**
 * Bumped whenever filters are cleared from OUTSIDE the drawer body. Bodies
 * such as react-admin's `FilterLiveSearch` seed their inputs once on mount and
 * never re-read `filterValues`, so the Filters drawer body is keyed on this to
 * drop a stale search string after Clear.
 */
export const FILTERS_RESET_NONCE_KEY = 'framework.filtersResetNonce';

const listOf = (manifest: ReturnType<typeof usePageManifestOptional>) =>
  manifest ? manifest.tab?.list ?? manifest.page.list : undefined;

/** The list's `activeFilters` opt-in, normalised. */
export const activeFiltersConfig = (
  list: ListManifest | undefined
): { enabled: boolean; describe?: ActiveFilterDescriber } => {
  const opt = list?.activeFilters;
  if (!opt) return { enabled: false };
  return { enabled: true, describe: typeof opt === 'object' ? opt.describe : undefined };
};

/**
 * Applied filter state + clear helpers for the current list. Safe outside a
 * ListScope (everything reports "no filters").
 */
export const useActiveFilters = () => {
  const manifest = usePageManifestOptional();
  const { enabled, describe } = activeFiltersConfig(listOf(manifest));
  const listContext = useContext(ListContext);
  const filterValues = (listContext?.filterValues ?? {}) as Record<string, unknown>;
  const displayedFilters = (listContext?.displayedFilters ?? {}) as Record<string, boolean>;
  const setFilters = listContext?.setFilters;
  const [nonce, setNonce] = usePageValue<number>(FILTERS_RESET_NONCE_KEY, 0);

  const keys = useMemo(() => activeFilterKeys(filterValues), [filterValues]);

  // RA (`useListParams`, disableSyncWithLocation) applies `setFilters` on a
  // `setTimeout(0)`; queue the drawer-body remount behind it (timers run FIFO)
  // so remounted inputs seed from the cleared values, not the old ones.
  const remountBodyAfterApply = useCallback(() => {
    setTimeout(() => setNonce(nonce + 1), 0);
  }, [nonce, setNonce]);

  const removeKey = useCallback(
    (key: string) => {
      if (!setFilters) return;
      const nextDisplayed = { ...displayedFilters };
      delete nextDisplayed[key];
      setFilters(withoutFilterKey(filterValues, key), nextDisplayed, false);
      remountBodyAfterApply();
    },
    [setFilters, filterValues, displayedFilters, remountBodyAfterApply]
  );

  const clearAll = useCallback(() => {
    if (!setFilters) return;
    // Second arg must be a `{ source: true }` map — empty means none shown.
    setFilters({}, {}, false);
    remountBodyAfterApply();
  }, [setFilters, remountBodyAfterApply]);

  return {
    enabled: enabled && Boolean(listContext),
    describe,
    filterValues,
    keys,
    count: keys.length,
    removeKey,
    clearAll,
    nonce,
  };
};

const pluralFilters = (n: number) => `${n} filter${n === 1 ? '' : 's'}`;

/**
 * "Filtered by" strip under the tab bar: one removable chip per applied
 * filter and a Clear all button. Renders nothing while the list is
 * unfiltered, so it doubles as the "is anything filtering this?" signal.
 */
export const ActiveFiltersBar = () => {
  const { enabled, describe, filterValues, keys, count, removeKey, clearAll } =
    useActiveFilters();
  if (!enabled || count === 0) return null;

  return (
    <Box
      role="status"
      aria-label={`${pluralFilters(count)} applied`}
      data-testid="active-filters-bar"
      sx={(theme: Theme) => ({
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 0.75,
        px: 1.5,
        py: 0.75,
        m: 0,
        bgcolor: alpha(
          theme.palette.warning.main,
          theme.palette.mode === 'dark' ? 0.18 : 0.12
        ),
        borderBottom: `1px solid ${alpha(theme.palette.warning.main, 0.45)}`,
        color: 'text.primary',
      })}
    >
      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, mr: 0.5 }}>
        <FilterAltIcon fontSize="small" sx={{ color: 'warning.main' }} />
        <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
          Filtered by
        </Typography>
      </Box>
      {keys.map((key) => {
        const chip = describeFilter(key, filterValues[key], filterValues, describe);
        const text =
          chip.value !== undefined && chip.value !== null && chip.value !== '' ? (
            <>
              <Box component="span" sx={{ fontWeight: 600 }}>
                {chip.label}:
              </Box>{' '}
              {chip.value}
            </>
          ) : (
            <Box component="span" sx={{ fontWeight: 600 }}>
              {chip.label}
            </Box>
          );
        return (
          <Chip
            key={key}
            size="small"
            label={text}
            onDelete={() => removeKey(key)}
            data-testid={`active-filter-${key}`}
            sx={{
              maxWidth: 360,
              bgcolor: 'background.paper',
              border: 1,
              borderColor: 'divider',
            }}
          />
        );
      })}
      <Button
        size="small"
        color="warning"
        variant="outlined"
        startIcon={<FilterAltOffIcon fontSize="small" />}
        onClick={clearAll}
        data-testid="active-filters-clear"
        sx={{ ml: 'auto', py: 0.25, whiteSpace: 'nowrap', bgcolor: 'background.paper' }}
      >
        Clear all
      </Button>
    </Box>
  );
};

/** Filters drawer header button: clear every applied filter. */
export const ClearFiltersHeaderAction = () => {
  const { enabled, count, clearAll } = useActiveFilters();
  if (!enabled || count === 0) return null;
  return (
    <Tooltip title={`Clear ${pluralFilters(count)}`}>
      <IconButton
        onClick={clearAll}
        size="small"
        sx={{ color: 'inherit' }}
        aria-label="Clear all filters"
        data-testid="filters-drawer-clear"
      >
        <FilterAltOffIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );
};

/** Filters action icon with a count badge while filters are applied. */
export const useFiltersActionDecoration = (
  icon: React.ReactElement,
  label: string
): { icon: React.ReactElement; label: string; active: boolean } => {
  const { enabled, count } = useActiveFilters();
  if (!enabled || count === 0) return { icon, label, active: false };
  return {
    icon: (
      <Badge
        badgeContent={count}
        color="warning"
        overlap="circular"
        sx={{
          '& .MuiBadge-badge': {
            fontSize: 10,
            fontWeight: 700,
            height: 16,
            minWidth: 16,
            px: 0.5,
            top: 2,
            right: 2,
          },
        }}
      >
        {icon}
      </Badge>
    ),
    label: `${label} (${count} active)`,
    active: true,
  };
};
