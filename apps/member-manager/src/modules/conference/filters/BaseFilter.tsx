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
}) => {
  const { selectedTab, conferences } = useConferenceContext();
  const { filterValues, setFilters } = useListFilterContext();

  // One row per event per year: pick the year, then one of that year's events.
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
    const restored = ensureConferenceInFilters(filterValues);
    setFilters(restored, filterValues, false);
  }, [filterValues, setFilters]);

  const conferenceIsSelected = (val: any, filters: any) => {
    const current = getPrimaryConferenceId(filters);
    const id =
      typeof val === "object" && val != null ? val.conference : val;
    return sameConferenceId(current, id);
  };

  /** Radio: switch conference, never clear to none. X / re-click is a no-op. */
  const conferenceToggleFilter = (val: any, filters: any) => {
    const conferenceId = Number(typeof val === "object" ? val?.conference : val);

    if (Number.isNaN(conferenceId)) {
      return ensureConferenceInFilters(filters);
    }

    if (sameConferenceId(getPrimaryConferenceId(filters), conferenceId)) {
      // Already selected — keep it (blocks X / toggle-off).
      return filters;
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

      {includeYear && years.length > 0 && (
        <FilterList label="Year" icon={<CalendarTodayIcon />}>
          {years.map(({ year, row }) => {
            const rowConferenceId = getConferenceFilterId(row);
            // Picking a year selects a conference row in it, on every tab
            // (ConferenceListSync takes the year from the row; the catalog
            // resources reject a `year` filter with a 400).
            const value = { conference: rowConferenceId };
            return (
              <FilterListItem
                key={`year-${year}`}
                label={year.toString()}
                value={value}
                isSelected={conferenceIsSelected}
                toggleFilter={conferenceToggleFilter}
              />
            );
          })}
        </FilterList>
      )}

      <FilterList label="Conference" icon={<EventIcon />}>
        {events.map((conference: IConference & { entityId?: number }) => {
          const conferenceId = getConferenceFilterId(conference);
          if (conferenceId == null) return null;

          const value = { conference: conferenceId };

          return (
            <FilterListItem
              key={`conference-${conferenceId}`}
              label={
                conference.status === "Cancelled"
                  ? `${conference.name} · Cancelled`
                  : conference.name
              }
              value={value}
              isSelected={conferenceIsSelected}
              toggleFilter={conferenceToggleFilter}
            />
          );
        })}
      </FilterList>
    </>
  );
};

export default BaseFilter;
