import React, { useState } from "react";
import { ButtonBase, ListItemText, Menu, MenuItem } from "@mui/material";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import { useStore } from "react-admin";
import { useConferenceContext, useConferenceSelection } from "../ConferenceContext";
import { CONFERENCE_SELECTION_STORE_KEY, ConferenceSelection } from "../helpers/conferenceSelection";
import {
  ConferenceRow,
  eventOptions,
  findRow,
  isFinalStatus,
  rowId,
  rowYear,
  yearOptions,
} from "../helpers/conferenceYears";

/** A title segment that opens a picker; inherits the bar's font and colour. */
const TitleMenu = ({
  label,
  ariaLabel,
  options,
  selectedId,
  onPick,
}: {
  label: React.ReactNode;
  ariaLabel: string;
  options: { id: number; primary: string; secondary?: string }[];
  selectedId: number | null;
  onPick: (id: number) => void;
}) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <ButtonBase
        aria-label={ariaLabel}
        aria-haspopup="menu"
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{
          font: "inherit",
          color: "inherit",
          textTransform: "inherit",
          letterSpacing: "inherit",
          verticalAlign: "baseline",
          borderRadius: 1,
          px: 0.25,
          "&:hover, &:focus-visible": { bgcolor: "action.hover" },
        }}
      >
        {label}
        <ArrowDropDownIcon fontSize="small" sx={{ ml: -0.25 }} />
      </ButtonBase>
      <Menu anchorEl={anchor} open={anchor != null} onClose={() => setAnchor(null)}>
        {options.map((option) => (
          <MenuItem
            key={option.id}
            selected={option.id === selectedId}
            onClick={() => {
              setAnchor(null);
              onPick(option.id);
            }}
          >
            <ListItemText primary={option.primary} secondary={option.secondary} />
          </MenuItem>
        ))}
      </Menu>
    </>
  );
};

const statusSuffix = (row: ConferenceRow) =>
  isFinalStatus(row.status) ? ` [${String(row.status).toUpperCase()}]` : "";

/**
 * Bar title for the Conference Manager: `2026 ▾  FALL CONFERENCE [ARCHIVED] ▾`
 * (the framework appends " : <tab label>"). The year menu lists the selected
 * event's years; the name menu lists every event, at the selected year when it
 * has one. Both select one conference row; every tab follows the store.
 */
const ConferenceTitle = () => {
  const { conferences } = useConferenceContext();
  const selection = useConferenceSelection();
  const [, setSelection] = useStore<ConferenceSelection | undefined>(CONFERENCE_SELECTION_STORE_KEY, undefined);
  const row = findRow(conferences, selection.conference);
  if (!row) return <>Conference Manager</>;

  const year = rowYear(row);
  const pick = (id: number) => {
    const target = findRow(conferences, id);
    const targetYear = rowYear(target);
    if (target && targetYear != null) setSelection({ conference: id, year: targetYear });
  };

  const years = yearOptions(conferences, row).map((option) => ({
    id: rowId(option.row) as number,
    primary: String(option.year),
    secondary: isFinalStatus(option.row.status) ? String(option.row.status) : undefined,
  }));
  const events = eventOptions(conferences, year).map((option) => ({
    id: rowId(option) as number,
    primary: String(option.name ?? ""),
    secondary: rowYear(option) !== year ? `latest: ${rowYear(option)}` : undefined,
  }));

  return (
    <>
      <TitleMenu label={year ?? "—"} ariaLabel="Conference year" options={years} selectedId={rowId(row)} onPick={pick} />{" "}
      <TitleMenu
        label={`${row.name ?? "Conference"}${statusSuffix(row)}`}
        ariaLabel="Conference"
        options={events}
        selectedId={rowId(row)}
        onPick={pick}
      />
    </>
  );
};

export default ConferenceTitle;
