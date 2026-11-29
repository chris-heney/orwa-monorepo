import React from "react";
import { Alert, Box, Card, Divider, Grid, Typography } from "@mui/material";
import { useWatch } from "react-hook-form";
import {
  AutocompleteArrayInput,
  BooleanInput,
  useRecordContext,
  DateInput,
  NumberInput,
  ReferenceInput,
  SelectInput,
  TextInput,
} from "react-admin";
import { StateChoices, conferenceStatus } from "../../../helpers/Data";
import FileUploadField from "../../_components/FileUploadField";
import { formSectionCardSx } from "../../../css/formLayout";

/** Archived / Cancelled years are history: read-only except their status. */
const FINAL_STATUSES = ["Archived", "Cancelled"];

const ConferenceFormFields = () => {
  const record = useRecordContext<{ backfilled?: boolean; year?: number }>();
  const status = useWatch({ name: "status" }) as string | undefined;
  const readOnly = FINAL_STATUSES.includes(String(status ?? ""));

  return (
    <>
    <Card sx={formSectionCardSx}>
      <Grid container spacing={2} alignItems="flex-start">
        <Grid item xs={12} md={3}>
          <NumberInput
            source="year"
            label="Year"
            fullWidth
            disabled={readOnly}
            helperText="One record per conference per year"
          />
        </Grid>
        <Grid item xs={12} md={5}>
          <SelectInput
            source="status"
            label="Status"
            fullWidth
            choices={conferenceStatus}
            helperText={readOnly ? "Change the status to edit this year" : false}
          />
        </Grid>
        <Grid item xs={12}>
          {readOnly && (
            <Alert severity="info" sx={{ mb: 1 }}>
              {record?.year ?? "This year"} is {String(status).toLowerCase()} and kept as a historic
              record: its settings are read-only so next year's setup can't overwrite them.
            </Alert>
          )}
          {record?.backfilled && (
            <Alert severity="warning">
              Reconstructed from that year's registrations and schedule — the original
              settings (prices, venue, hub text) were not kept.
            </Alert>
          )}
        </Grid>
      </Grid>
    </Card>
    <Box
      component="fieldset"
      disabled={readOnly}
      sx={{ border: 0, p: 0, m: 0, minWidth: 0, opacity: readOnly ? 0.75 : 1 }}
    >
    <Grid
      container
      spacing={0}
      gap={0}
      alignItems={"stretch"}
      justifyItems={"stretch"}
      alignSelf={"stretch"}
    >
      <Grid
        item
        xs={12}
        md={6}
        sm={12}
        alignItems={"stretch"}
        justifyItems={"stretch"}
        alignSelf={"stretch"}
      >
        {/* DETAILS */}
        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Details</Typography>
          <Typography variant="body1">
            Please enter the details of the event below.
          </Typography>
          <Divider />
          <Grid item xs={12} sm={12} md={12} lg={12}>
            <TextInput
              helperText={false}
              source="name"
              label="Name"
              fullWidth
            />
            <TextInput
              helperText={false}
              source="slug"
              label="Slug"
              fullWidth
            />
            <TextInput
              helperText={false}
              source="description"
              label="Description"
              fullWidth
              multiline
              rows={5}
            />
            <BooleanInput
              source="has_voting_delegates"
              label="Has voting delegates (ORWA / ORWAAG voting status on attendees)"
              helperText={false}
            />
            <TextInput
              source="closed_message"
              label="Closed Message"
              helperText="Message to display when conference is closed for the conference registration"
              fullWidth
              multiline
              rows={5}
            />
            <TextInput
              source="brochure_link"
              label="Borchure Link"
              helperText="Displays a link on the conference hub to the booklet"
              fullWidth
              multiline
            />
          </Grid>
        </Card>

        {/* Registration Details */}

        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Registration Details</Typography>
          <Divider />
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="booths_available"
                label="Booths Available"
                fullWidth
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="training_hours_available"
                label="Training Hours Available"
                fullWidth
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="non_member_fee"
                label="Non Member Fee"
                fullWidth
                type="decimal"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="booth_price"
                label="Booth Price 1"
                fullWidth
                type="decimal"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="booth_price_2"
                label="Booth Price 2"
                fullWidth
                type="decimal"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="purchasable_booths"
                label="Purchasable Booths"
                fullWidth
                helperText="How many booths can be purchased at the conference?"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="available_contestants"
                label="Available Golf Contestants"
                fullWidth
                helperText="Golf tournament inventory — only Golfer tickets count against this limit. Fishing tickets are not limited by it."
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="booth_capacity"
                label="Booth Capacity"
                fullWidth
                helperText="Total booths for this year; next year's setup starts Booths Available here."
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <NumberInput
                source="contestant_capacity"
                label="Golf Contestant Capacity"
                fullWidth
                helperText="Total golf spots for this year; next year's setup starts Available Golf Contestants here."
              />
            </Grid>
          </Grid>
        </Card>

        {/* LOCATION */}
        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Venue</Typography>
          <Typography variant="body1">
            Please enter the Venue of the event below.
          </Typography>
          <Divider />
          <Grid container spacing={2}>
            <Grid item xs={12} sm={12} md={12} lg={12}>
              <TextInput
                helperText={false}
                source="venue.name"
                label="Venue Name"
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={12} md={6} lg={6}>
              <TextInput
                helperText={false}
                source="venue.street"
                label="Street"
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={12} md={6} lg={6}>
              <TextInput
                helperText={false}
                source="venue.city"
                label="City"
                fullWidth
              />
            </Grid>
            <Grid item xs={12} sm={12} md={6} lg={6}>
              <SelectInput
                helperText={false}
                source="venue.state"
                label="State"
                fullWidth
                choices={StateChoices}
              />
            </Grid>
            <Grid item xs={12} sm={12} md={6} lg={6}>
              <TextInput
                helperText={false}
                source="venue.zip"
                label="Zip"
                fullWidth
              />
              <Grid />
            </Grid>
          </Grid>
        </Card>
      </Grid>

      <Grid
        item
        xs={12}
        md={6}
        sm={12}
        alignItems={"stretch"}
        justifyItems={"stretch"}
        alignSelf={"stretch"}
      >
        {/* EVENT DATES */}
        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Dates</Typography>
          <Typography variant="body1">Enter conference dates below.</Typography>
          <Divider />
          <Grid container spacing={2}>
            <Grid item xs={6}>
              <DateInput
                helperText={false}
                source="start_date"
                label="Start Date"
                fullWidth
              />
            </Grid>
            <Grid item xs={6}>
              <DateInput
                helperText={false}
                source="end_date"
                label="End Date"
                fullWidth
              />
            </Grid>
            <Grid item xs={6}>
              <DateInput
                helperText={false}
                source="registration_start"
                label="Registration Start Date"
                fullWidth
              />
            </Grid>
            <Grid item xs={6}>
              <DateInput
                helperText={false}
                source="registration_end"
                label="Registration End Date"
                fullWidth
              />
            </Grid>
            <Grid item xs={6}>
              <DateInput
                helperText={false}
                source="online_registration_end"
                label="Early Registration End Date"
                fullWidth
              />
            </Grid>
          </Grid>
        </Card>

        {/* Conference Extras */}
        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Conference Extras</Typography>
          <Typography variant="body1">
            Please Select the Conference Extras Below.
          </Typography>
          <Divider />
          <ReferenceInput
            source="conference_extras"
            reference="conference-extras"
            fullWidth
            perPage={1000}
          >
            <AutocompleteArrayInput optionText={"name"} />
          </ReferenceInput>
        </Card>

        {/* Conference Tickets */}
        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Conference Tickets</Typography>
          <Typography variant="body1">
            Please Select the Conference Tickets Below.
          </Typography>
          <Divider />
          <ReferenceInput
            source="conference_tickets"
            reference="conference-tickets"
            fullWidth
            perPage={1000}
          >
            <AutocompleteArrayInput optionText={"name"} />
          </ReferenceInput>
        </Card>

        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Settings</Typography>
          <Divider />
          <Grid item xs={12} sm={12} md={12} lg={12}>
            <TextInput
              helperText={
                "Recipient Email for Confenrence Manager Applications"
              }
              source="recipient"
              label="Recipient Email"
              fullWidth
            />
          </Grid>
        </Card>
        {/* Media */}

        <Card sx={formSectionCardSx}>
          <Typography variant="h5">Media</Typography>
          <Divider sx={{ mb: 2 }} />
          <Grid container columnSpacing={2} rowSpacing={1}>
            <FileUploadField source="logo" label="Conference Logo" />
            <FileUploadField source="booth_map" label="Booth Map" />
          </Grid>
        </Card>
      </Grid>
    </Grid>
    </Box>
    </>
  );
};

export default ConferenceFormFields;
