import React from "react";
import {
  Box,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { SimpleForm } from "react-admin";
import { useScheduleContext } from "../ScheduleProvider";
import ScheduleForm from "./ScheduleForm";
import { useConferenceContext } from "../../conference/ConferenceContext";

const EditScheduleModal: React.FC = () => {
  const {
    handleClose,
    editingRecord,
    saving,
    handleDelete,
    handleSave,
  } = useScheduleContext();

  const { isCreating } = useConferenceContext();

  return (
    <Dialog
      open={isCreating}
      onClose={handleClose}
      fullWidth
      maxWidth="sm"
      PaperProps={{ sx: { borderRadius: 2 } }}
    >
      <DialogTitle
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          pr: 1.5,
        }}
      >
        {editingRecord ? "Edit Schedule Item" : "New Schedule Item"}
        <IconButton
          aria-label="Close"
          onClick={handleClose}
          size="small"
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ px: 3, py: 2.5 }}>
        {saving ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress />
          </Box>
        ) : (
          <SimpleForm toolbar={false} sx={{ p: 0 }}>
            <ScheduleForm
              onDelete={handleDelete}
              onCancel={handleClose}
              record={editingRecord}
              onSave={handleSave}
            />
          </SimpleForm>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default EditScheduleModal;
