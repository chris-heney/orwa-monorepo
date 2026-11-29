import React, { useEffect } from "react";
import { Box, Card, Typography, Divider } from "@mui/material";
import { Button, useRecordContext } from "react-admin";
import { useFormContext, useWatch } from "react-hook-form";
import ConferenceWebsiteAccordionBuilder from "./ConferenceWebsiteAccordionBuilder";
import ConferenceFormFields from "./ConferenceFormFields";
import { formSectionCardSx } from "../../../css/formLayout";

const ConferenceForm = () => {
  const record = useRecordContext();
  const { setValue } = useFormContext();
  // Archived / Cancelled years are history: their hub text is read-only too.
  const status = useWatch({ name: "status" }) as string | undefined;
  const readOnly = status === "Archived" || status === "Cancelled";

  useEffect(() => {
    if (!record) return;

    // Strapi 5 can return null for empty repeatable components; RHF needs real arrays.
    for (const field of [
      "conference_details",
      "attendee_information",
      "vendor_information",
    ] as const) {
      const value = record[field];
      setValue(field, Array.isArray(value) ? value : []);
    }
  }, [record, setValue]);

  const handleRedirect = () => {
    if (record?.id) {
      window.open(`/conference-hub/?conference_id=${record.id}&admin`, "_blank");
    }
  };

  return (
    <Box sx={{ p: 0, m: 0 }}>
      <ConferenceFormFields />

      <Box
        sx={{
          position: "relative",
          textAlign: "center",
          mb: 4,
          p: 2,
          backgroundColor: "primary.main",
          color: "common.white",
          borderRadius: "8px",
        }}
      >
        <Typography variant="h4" fontWeight="bold">
          Conference Hub Settings
        </Typography>
        <Typography variant="subtitle1">
          Manage all settings and configurations for your conference.
        </Typography>

        {/* Visit Button */}
        <Button
          variant="contained"
          label="Visit Conference Hub"
          onClick={handleRedirect}
          sx={{
            position: "absolute",
            top: "50%",
            right: "16px",
            transform: "translateY(-50%)",
            backgroundColor: "common.white",
            color: "primary.main",
            fontWeight: "bold",
            "&:hover": {
              backgroundColor: "grey.100",
            },
          }}
        />
      </Box>

      {/* Accordion Sections */}
      <Box
        component="fieldset"
        disabled={readOnly}
        sx={{ border: 0, p: 0, m: 0, minWidth: 0, opacity: readOnly ? 0.75 : 1 }}
      >
      {[
        {
          title: "Conference Details",
          field: "conference_details",
          caption:
            "These details will populate the accordion on the dashboard page of the conference hubs.",
        },
        {
          title: "Attendee Information",
          field: "attendee_information",
          caption:
            "The details will popualte the attendee information section of the conference hub.",
        },
        {
          title: "Vendor Information",
          field: "vendor_information",
          caption:
            "The details will populate the vendor information section of the conference hub.",
        },
      ].map((accordion, index) => (
        <Card key={index} sx={formSectionCardSx}>
          <ConferenceWebsiteAccordionBuilder
            title={accordion.title}
            caption={accordion.caption}
            field={accordion.field}
          />
        </Card>
      ))}
      </Box>

      {/* Footer Divider */}
      <Divider sx={{ mt: 4 }} />
    </Box>
  );
};

export default ConferenceForm;
