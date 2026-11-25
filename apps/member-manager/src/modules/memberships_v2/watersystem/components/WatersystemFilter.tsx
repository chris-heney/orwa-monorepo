import React from "react";
import { Box } from "@mui/material";
import {
  FilterList,
  FilterListItem,
  FilterLiveSearch,
  Loading,
  useListFilterContext,
} from "react-admin";
import BadgeIcon from "@mui/icons-material/Badge";
import MoneyIcon from "@mui/icons-material/AttachMoney";
import ShieldIcon from "@mui/icons-material/GppGood";
import RegionIcon from "@mui/icons-material/SouthAmerica";
import WorkmansCompIcon from "@mui/icons-material/MedicalInformation";
import {
  activeMembershipFilter,
  expiringMembershipFilter,
  inactiveMembershipFilter,
  membershipToday,
} from "@orwa/membership-status";
import DateRangeFilter from "./DateRangeFilter";
import { SavedFiltersSection } from "../../../_components/SavedFiltersSection";
import { isSelected, toggleFilter } from "../../../conference/helpers/selectFilters";
import ContactTitleFilter from "./ContactTitleFilter";

/** Filters drawer body for the Water Systems tab (renders inside the tab's ListScope). */
const WaterSystemFilter = () => {
  const { filterValues } = useListFilterContext();

  const today = membershipToday();

  return !filterValues ? (
    <Loading />
  ) : (
    <Box sx={{ p: 2 }}>
        <SavedFiltersSection />
        <FilterLiveSearch />
        {/* Renders its own section header: the toggle beside the label both
            shows the fields and applies/removes the range. */}
        <DateRangeFilter
          fields={[
            "payment_last_date",
            "application_date",
            "directory_sent_date",
            "payment_previous_date",
          ]}
        />
        {/* The one membership definition (`@orwa/membership-status`): Strapi
            stores the expiration, "Member" = expiration after today. */}
        <FilterList label="Member Status" icon={<BadgeIcon />}>
          <FilterListItem label="Member" value={activeMembershipFilter(today)} />
          <FilterListItem label="Non Member" value={inactiveMembershipFilter(today)} />
          <FilterListItem
            label="Expiring in 1 month"
            value={expiringMembershipFilter(30, today)}
          />
        </FilterList>
        <FilterList label="RD Funded" icon={<MoneyIcon />}>
          <FilterListItem label="Yes" value={{ funding: true }} />
          <FilterListItem label="No" value={{ funding: false }} />
        </FilterList>
        <FilterList label="ORWAAG Member" icon={<ShieldIcon />}>
          <FilterListItem label="Yes" value={{ orwaag: true }} />
          <FilterListItem label="No" value={{ orwaag: false }} />
        </FilterList>
        <FilterList label="Workman's Comp" icon={<WorkmansCompIcon />}>
          <FilterListItem label="Yes" value={{ workmans_comp: true }} />
          <FilterListItem label="No" value={{ workmans_comp: false }} />
        </FilterList>
        <ContactTitleFilter />
        <FilterList label="Region" icon={<RegionIcon />}>
          <FilterListItem
            label="Region 1"
            value={{ region: "Region 1" }}
            isSelected={isSelected}
            toggleFilter={toggleFilter}
          />
          <FilterListItem
            label="Region 2"
            value={{ region: "Region 2" }}
            isSelected={isSelected}
            toggleFilter={toggleFilter}
          />
          <FilterListItem
            label="Region 3"
            value={{ region: "Region 3" }}
            isSelected={isSelected}
            toggleFilter={toggleFilter}
          />
          <FilterListItem
            label="Region 4"
            value={{ region: "Region 4" }}
            isSelected={isSelected}
            toggleFilter={toggleFilter}
          />
        </FilterList>
    </Box>
  );
};
export default WaterSystemFilter;
