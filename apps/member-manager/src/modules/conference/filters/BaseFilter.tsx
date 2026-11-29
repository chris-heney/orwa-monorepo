import React, { useEffect, useState } from "react";
import {
  FilterList,
  FilterListItem,
  FilterLiveSearch,
  useListFilterContext,
} from "react-admin";
import EventIcon from "@mui/icons-material/Event";
import CalendarTodayIcon from "@mui/icons-material/CalendarToday";
import { IConference } from "../types";
import { useConferenceContext } from "../ConferenceContext";
import {
  ensureConferenceInFilters,
  getConferenceFilterId,
  getPrimaryConferenceId,
} from "../helpers/mergeConferenceAcrossTabFilters";
import { eventOptions, findRow, rowYear, yearOptions } from "../helpers/conferenceYears";

interface BaseFilterProps {
  filterValues?: any;
  conferences: IConference[];
  selectedTab: string;
  includeSearch?: boolean;
  includeYear?: boolean;
  /** Kept for API compat; conference is always single-select (radio). */
  multipleConferenceSelection?: boolean;
  /** Kept for API compat; conference never allows empty selection. */
  disableDeselect?: boolean;
  includeSavedQueries?: boolean;
}

const sameConferenceId = (a: unknown, b: unknown) => {
  if (a == null || b == null || a === "" || b === "") return false;
  const na = Number(a);
  const nb = Number(b);
  return !Number.isNaN(na) && !Number.isNaN(nb) && na === nb;
};

const BaseFilter: React.FC<BaseFilterProps> = ({
  includeSearch = true,
  includeYear = true,
  multipleConferenceSelection = false,
}) => {
  const { selectedTab, conferences } = useConferenceContext();
  const { filterValues, setFilters } = useListFilterContext();

  // One row per event per year: list each event once (its row for the
  // selected year when it has one) and the selected event's own years.
  const selectedRow = findRow(conferences, getPrimaryConferenceId(filterValues));
  const selectedYear = rowYear(selectedRow);
  const events = eventOptions(conferences, selectedYear);
  const years = yearOptions(conferences, selectedRow);

  const [searchKey, setSearchKey] = useState(`search-${selectedTab}`);

  useEffect(() => {
    setSearchKey(`search-${selectedTab}-${Date.now()}`);
  }, [selectedTab]);

  // Conference is radio: never allow an empty selection in the list filter context.
  useEffect(() => {
    if (getPrimaryConferenceId(filterValues) != null) return;
    const restored = ensureConferenceInFilters(
      filterValues,
      multipleConferenceSelection ? "tickets" : selectedTab
    );
    setFilters(restored, filterValues, false);
  }, [filterValues, selectedTab, multipleConferenceSelection, setFilters]);

  const conferenceIsSelected = (val: any, filters: any) => {
    const current = getPrimaryConferenceId(filters);
    if (multipleConferenceSelection) {
      const id = typeof val === "object" ? val?.conferences?.[0] : val;
      return sameConferenceId(current, id);
    }
    const id =
      typeof val === "object" && val != null ? val.conference : val;
    return sameConferenceId(current, id);
  };

  /** Radio: switch conference, never clear to none. X / re-click is a no-op. */
  const conferenceToggleFilter = (val: any, filters: any) => {
    const conferenceId = multipleConferenceSelection
      ? typeof val === "object"
        ? Number(val?.conferences?.[0] ?? val)
        : Number(val)
      : typeof val === "object"
        ? Number(val.conference)
        : Number(val);

    if (conferenceId == null || Number.isNaN(conferenceId)) {
      return ensureConferenceInFilters(
        filters,
        multipleConferenceSelection ? "tickets" : selectedTab
      );
    }

    if (sameConferenceId(getPrimaryConferenceId(filters), conferenceId)) {
      // Already selected — keep it (blocks X / toggle-off).
      return filters;
    }

    if (multipleConferenceSelection) {
      const { conference, ...rest } = filters;
      return { ...rest, conferences: [conferenceId] };
    }

    const { conferences: _c, ...rest } = filters;
    return { ...rest, conference: conferenceId };
  };

  return (
    <>
      {includeSearch && (
        <FilterLiveSearch
          key={searchKey}
          defaultValue={filterValues?.q || ""}
          source="q"
          fullWidth
        />
      )}

      <FilterList label="Conference" icon={<EventIcon />}>
        {events.map((conference: IConference & { entityId?: number }) => {
          const conferenceId = getConferenceFilterId(conference);
          if (conferenceId == null) return null;

          const value = multipleConferenceSelection
            ? { conferences: [conferenceId] }
            : { conference: conferenceId };

          return (
            <FilterListItem
              key={`conference-${conferenceId}`}
              label={conference.name}
              value={value}
              isSelected={conferenceIsSelected}
              toggleFilter={conferenceToggleFilter}
            />
          );
        })}
      </FilterList>

      {includeYear && years.length > 0 && (
        <FilterList label="Year" icon={<CalendarTodayIcon />}>
          {years.map(({ year, row }) => {
            const rowConferenceId = getConferenceFilterId(row);
            // Picking a year selects that event's row for the year, on every
            // tab (catalog and Edit tabs filter by conference, not year).
            const value = multipleConferenceSelection
              ? { conferences: [rowConferenceId], year }
              : { conference: rowConferenceId, year };
            return (
              <FilterListItem
                key={`year-${year}`}
                label={row.status === "Cancelled" ? `${year} · Cancelled` : year.toString()}
                value={value}
                isSelected={conferenceIsSelected}
                toggleFilter={(val: any, filters: any) => {
                  const next = conferenceToggleFilter(val, filters);
                  return next === filters ? filters : { ...next, year };
                }}
              />
            );
          })}
        </FilterList>
      )}
    </>
  );
};

export default BaseFilter;
