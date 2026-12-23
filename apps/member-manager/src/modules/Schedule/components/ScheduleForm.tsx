import React, { useState } from "react";
import { Button, Grid, Box } from "@mui/material";
import { TextInput, NumberInput, DateInput } from "react-admin";
import { LocalizationProvider, TimeField } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import dayjs, { Dayjs } from "dayjs";
import { useFormContext } from "react-hook-form";
import { useConferenceContext } from "../../conference/ConferenceContext";

interface ConferenceScheduleFormProps {
  record?: any;
  onSave: (data: any) => void;
  onDelete: () => void;
  onCancel?: () => void;
}

const parseTimeString = (timeString: string | null): Dayjs | null => {
  if (!timeString) return null;
  const [hours, minutes, seconds = "0"] = timeString.split(":");
  const [sec] = seconds.split(".");
  const date = new Date();
  date.setHours(parseInt(hours, 10));
  date.setMinutes(parseInt(minutes, 10));
  date.setSeconds(parseInt(sec, 10));
  return dayjs(date);
};

const ScheduleForm: React.FC<ConferenceScheduleFormProps> = ({
  record,
  onSave,
  onDelete,
  onCancel,
}) => {
  const { conferenceId: conference, year, conferences, conferenceIndex } = useConferenceContext();
  const form = useFormContext();

  const conferenceStartDate =
    Array.isArray(conferences) && conferences[conferenceIndex]
      ? conferences[conferenceIndex].start_date
      : null;

  const [startTime, setStartTime] = useState<Dayjs | null>(
    record?.start ? parseTimeString(record.start) : null
  );
  const [endTime, setEndTime] = useState<Dayjs | null>(
    record?.end ? parseTimeString(record.end) : null
  );

  const handleSave = () => {
    const updatedRecord = {
      id: record?.id,
      conference,
      year,
      ...form.getValues(),
      start: startTime ? startTime.format("HH:mm:ss") : null,
      end: endTime ? endTime.format("HH:mm:ss") : null,
    };
    onSave(updatedRecord);
  };

  return (
    <Box sx={{ width: "100%" }}>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={4}>
          <DateInput
            source="date"
            label="Date"
            fullWidth
            defaultValue={record?.date ?? conferenceStartDate}
            helperText={false}
          />
        </Grid>
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <Grid item xs={12} sm={4}>
            <TimeField
              fullWidth
              size="small"
              label="Start Time"
              value={startTime}
              onChange={(newValue: Dayjs | null) => setStartTime(newValue)}
              format="hh:mm A"
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TimeField
              fullWidth
              size="small"
              label="End Time"
              value={endTime}
              onChange={(newValue: Dayjs | null) => setEndTime(newValue)}
              format="hh:mm A"
            />
          </Grid>
        </LocalizationProvider>
        <Grid item xs={12}>
          <TextInput
            source="event"
            multiline
            label="Event"
            fullWidth
            defaultValue={record?.event}
            helperText={false}
          />
        </Grid>
        <Grid item xs={12}>
          <TextInput
            source="description"
            label="Description"
            fullWidth
            multiline
            minRows={3}
            defaultValue={record?.description}
            helperText={false}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextInput
            source="company"
            multiline
            label="Company"
            fullWidth
            defaultValue={record?.company}
            helperText={false}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextInput
            source="speaker"
            multiline
            label="Speaker"
            fullWidth
            defaultValue={record?.speaker}
            helperText={false}
          />
        </Grid>
        <Grid item xs={12} sm={8}>
          <TextInput
            source="location"
            multiline
            label="Location"
            fullWidth
            defaultValue={record?.location}
            helperText={false}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <NumberInput
            fullWidth
            source="training_hours"
            label="Training Hours"
            defaultValue={record?.training_hours}
            helperText={false}
          />
        </Grid>
      </Grid>
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 1.5,
          mt: 3,
          pt: 2,
          borderTop: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box>
          {record && record.id && (
            <Button variant="outlined" color="error" onClick={onDelete}>
              Delete
            </Button>
          )}
        </Box>
        <Box sx={{ display: "flex", gap: 1.5 }}>
          {onCancel && (
            <Button variant="text" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button variant="contained" onClick={handleSave}>
            Save
          </Button>
        </Box>
      </Box>
    </Box>
  );
};

export default ScheduleForm;
