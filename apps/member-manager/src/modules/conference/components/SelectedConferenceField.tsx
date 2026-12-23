import React from "react";
import { Typography } from "@mui/material";
import { useRecordContext } from "react-admin";
import { useConferenceContext, useConferenceSelection } from "../ConferenceContext";
import { conferenceLabel, findRow } from "../helpers/conferenceYears";

/**
 * "2027 Annual Conference" for the catalog tables: the ticket's, extra's or
 * add-on's own conference, else the selected one while its row still loads.
 * `label` is read by the datagrid for the header and saved column settings.
 */
const SelectedConferenceField = ({ source }: {
  source: string;
  label?: string;
  sortable?: boolean;
}) => {
  const { conferences } = useConferenceContext();
  const own = useRecordContext()?.[source];
  const selected = useConferenceSelection().conference;
  const row =
    (typeof own === "string" ? conferences.find((item) => String(item.id) === own) : undefined) ??
    findRow(conferences, selected);
  if (!row) return null;
  return (
    <Typography component="span" variant="body2" noWrap>
      {conferenceLabel(row)}
    </Typography>
  );
};

export default SelectedConferenceField;
