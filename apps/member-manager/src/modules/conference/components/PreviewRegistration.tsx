import React from "react";
import VisibilityIcon from "@mui/icons-material/Visibility";
import HeadingAction from "../../_components/heading/HeadingAction";
import { useConferenceContext, useConferenceSelection } from "../ConferenceContext";
import { findRow, rowId, rowYear } from "../helpers/conferenceYears";
import { registrationPreviewUrl } from "../helpers/registrationPreviewUrl";
import type { ActionManifest } from "../../../framework/manifest";

const PreviewRegistrationButton = () => {
  const { conferences } = useConferenceContext();
  const row = findRow(conferences, useConferenceSelection().conference);
  const id = rowId(row);
  const year = rowYear(row);

  const handleOpen = () => {
    if (id == null) return;
    window.open(registrationPreviewUrl(id, year), "_blank", "noopener,noreferrer");
  };

  return (
    <HeadingAction
      icon={<VisibilityIcon fontSize="small" />}
      label="Preview Registration"
      onClick={handleOpen}
      disabled={id == null}
      data-testid="heading-action-preview-registration"
    />
  );
};

export const previewRegistrationAction: ActionManifest = {
  id: "preview-registration",
  label: "Preview Registration",
  icon: VisibilityIcon,
  scope: "list",
  component: PreviewRegistrationButton,
  order: 55,
};

export default PreviewRegistrationButton;
