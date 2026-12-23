import React from "react";
import { AutocompleteInput, ReferenceInput, required, useRecordContext } from "react-admin";
import { useConferenceContext, useConferenceSelection } from "../ConferenceContext";
import { conferenceLabel, findRow, type ConferenceRow } from "../helpers/conferenceYears";

/**
 * The one conference (event + year) a ticket, extra or add-on belongs to. A new
 * record defaults to the conference being worked on.
 */
const ConferencePickerInput = () => {
  const isNew = useRecordContext()?.id == null;
  const { conferences } = useConferenceContext();
  const selected = findRow(conferences, useConferenceSelection().conference);

  return (
    <ReferenceInput
      reference="conferences"
      source="conference"
      perPage={1000}
      sort={{ field: "year", order: "DESC" }}
    >
      <AutocompleteInput
        label="Conference"
        optionText={(row: ConferenceRow) => conferenceLabel(row)}
        filterToQuery={(q: string) => (q ? { name: { $containsi: q } } : {})}
        defaultValue={isNew ? selected?.id : undefined}
        fullWidth
        helperText={false}
        validate={required("Conference is required")}
      />
    </ReferenceInput>
  );
};

export default ConferencePickerInput;
