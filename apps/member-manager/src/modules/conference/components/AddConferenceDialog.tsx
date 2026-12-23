import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  TextField,
  Typography,
} from "@mui/material";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import { useDataProvider, useNotify, useRefresh, useStore } from "react-admin";
import { useQueryClient } from "react-query";
import HeadingAction from "../../_components/heading/HeadingAction";
import { useConferenceContext } from "../ConferenceContext";
import {
  CONFERENCE_SELECTION_STORE_KEY,
  type ConferenceSelection,
} from "../helpers/conferenceSelection";
import {
  findRow,
  rowId,
  rowYear,
  seriesKey,
  type ConferenceRow,
} from "../helpers/conferenceYears";
import type { ActionManifest, PageCtx, TitleBarApi } from "../../../framework/manifest";
import CookieStore from "../../../helpers/ra-strapi-data-provider/src/CookieStore";
import { extractStrapiErrorMessage } from "../../../helpers/ra-strapi-data-provider/src/strapiErrorMessage";
import { getImpersonateRoleHeader } from "../../rbac-manager/rolePreview";

const NEW_CONFERENCE_VALUE = "__new__";

/** Everything a fork writes or links; the data provider caches reads for 30s. */
const FORKED_RESOURCES = [
  "conferences",
  "conference-tickets",
  "conference-extras",
  "registration-addons",
  "conference-sponsorships",
  "conference-schedules",
];

const getLatestPerSeries = (conferences: readonly ConferenceRow[]) => {
  const bySeries = new Map<string, ConferenceRow>();
  for (const row of conferences) {
    const key = seriesKey(row);
    const existing = bySeries.get(key);
    const y = rowYear(row) ?? 0;
    const prevY = existing ? rowYear(existing) ?? 0 : -1;
    if (!existing || y > prevY || (y === prevY && (rowId(row) ?? 0) > (rowId(existing) ?? 0))) {
      bySeries.set(key, row);
    }
  }
  return Array.from(bySeries.values()).sort((a, b) =>
    String(a.name ?? "").localeCompare(String(b.name ?? ""))
  );
};

export const AddConferenceButton: React.FC<{ ctx: PageCtx; api: TitleBarApi }> = ({ api }) => {
  const { conferences } = useConferenceContext();
  const notify = useNotify();
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  const dataProvider = useDataProvider();
  const [, setSelection] = useStore<ConferenceSelection | undefined>(
    CONFERENCE_SELECTION_STORE_KEY,
    undefined
  );

  const defaultYear = new Date().getFullYear() + 1;
  const yearOptions = useMemo(() => {
    const now = new Date().getFullYear();
    return [now, now + 1, now + 2, now + 3];
  }, []);

  const seriesOptions = useMemo(
    () => getLatestPerSeries(conferences as unknown as ConferenceRow[]),
    [conferences]
  );

  const [open, setOpen] = useState(false);
  const [year, setYear] = useState<number>(defaultYear);
  const [selectedSource, setSelectedSource] = useState<string>("");
  const [newName, setNewName] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<
    (ConferenceSelection & { message: string }) | null
  >(null);

  // Open the new conference only once the module's list contains it: selecting
  // an id the provider does not know yet falls back to the default conference.
  useEffect(() => {
    if (!created || !findRow(conferences as unknown as ConferenceRow[], created.conference)) return;
    setSelection({ conference: created.conference, year: created.year });
    api.setTab("edit");
    notify(created.message, { type: "success" });
    setCreated(null);
    setSubmitting(false);
    setOpen(false);
    // Tickets, extras, … now also belong to the new conference.
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [created, conferences]);

  const handleOpen = () => {
    setYear(defaultYear);
    setSelectedSource(
      seriesOptions.length > 0 ? String(rowId(seriesOptions[0]) ?? "") : NEW_CONFERENCE_VALUE
    );
    setNewName("");
    setError(null);
    setOpen(true);
  };

  const handleClose = () => {
    if (submitting) return;
    setOpen(false);
  };

  const isNew = selectedSource === NEW_CONFERENCE_VALUE;
  const selectedRow = useMemo(
    () => seriesOptions.find((r) => String(rowId(r)) === selectedSource) ?? null,
    [seriesOptions, selectedSource]
  );

  const canSubmit =
    !submitting &&
    Number.isInteger(year) &&
    year > 1900 &&
    (isNew ? newName.trim().length > 0 : selectedRow != null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);
    try {
      const apiBase = (import.meta.env.VITE_API_ENDPOINT || "").replace(/\/+$/, "");
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      const token = CookieStore.getCookie("token");
      if (token) headers.Authorization = `Bearer ${token}`;
      const impersonateRoleId = getImpersonateRoleHeader();
      if (impersonateRoleId) headers["X-Impersonate-Role"] = impersonateRoleId;
      const response = await fetch(`${apiBase}/api/conferences/fork`, {
        method: "POST",
        headers,
        cache: "no-store",
        body: JSON.stringify({
          year,
          sourceConferenceId: isNew ? null : rowId(selectedRow),
          name: isNew ? newName.trim() : undefined,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message =
          extractStrapiErrorMessage(payload) ||
          `Failed to create conference (${response.status})`;
        setError(message);
        setSubmitting(false);
        return;
      }

      const row = payload?.data;
      const cloned = payload?.meta?.cloned;
      const summary =
        !isNew && cloned
          ? ` (seeded ${cloned.tickets} tickets, ${cloned.extras} extras, ${cloned.addons} add-ons, ${cloned.sponsorships} sponsorships, ${cloned.schedules} schedule items)`
          : "";
      const message = `Created ${row?.name ?? newName.trim()} ${year}${summary}`;

      setCreated({ conference: Number(row?.id), year: Number(row?.year) || year, message });
      try {
        await Promise.all(
          FORKED_RESOURCES.map((resource) => dataProvider.invalidateResourceCache(resource))
        );
        await queryClient.refetchQueries(["conferences", "getList"], {}, { throwOnError: true });
      } catch {
        // It exists; never leave the form up inviting a second submit.
        setCreated(null);
        setSubmitting(false);
        setOpen(false);
        notify(`${message}. Reload the page to open it.`, { type: "warning" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create conference");
      setSubmitting(false);
    }
  };

  return (
    <>
      <HeadingAction
        icon={<AddCircleOutlineIcon fontSize="small" />}
        label="Add Conference"
        onClick={handleOpen}
        data-testid="heading-action-add-conference"
      />

      <Dialog open={open} onClose={handleClose} fullWidth maxWidth="xs">
        <form onSubmit={handleSubmit}>
          <DialogTitle>Add Conference</DialogTitle>
          <DialogContent>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
              {error && <Alert severity="error">{error}</Alert>}

              <TextField
                select
                label="Year"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                fullWidth
                required
              >
                {yearOptions.map((y) => (
                  <MenuItem key={y} value={y}>
                    {y}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                select
                label="Conference"
                value={selectedSource}
                onChange={(e) => {
                  setSelectedSource(e.target.value);
                  setError(null);
                }}
                fullWidth
                required
              >
                {seriesOptions.map((row) => {
                  const id = rowId(row);
                  const y = rowYear(row);
                  return (
                    <MenuItem key={String(id)} value={String(id)}>
                      {row.name}
                      {y ? ` (seed from ${y})` : ""}
                    </MenuItem>
                  );
                })}
                <MenuItem value={NEW_CONFERENCE_VALUE}>New</MenuItem>
              </TextField>

              {isNew ? (
                <TextField
                  label="Conference Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  fullWidth
                  required
                  autoFocus
                  placeholder="e.g. Annual Conference"
                />
              ) : (
                selectedRow && (
                  <Typography variant="body2" color="text.secondary">
                    Seeds pricing, venue, details, media, tickets, extras, add-ons,
                    schedule, and sponsorship tiers from{" "}
                    <strong>
                      {selectedRow.name}
                      {rowYear(selectedRow) ? ` (${rowYear(selectedRow)})` : ""}
                    </strong>
                    . Status starts as <strong>Coming Soon</strong> with dates cleared and
                    capacities reset.
                  </Typography>
                )
              )}
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={handleClose} disabled={submitting}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={!canSubmit}
              startIcon={submitting ? <CircularProgress size={16} /> : undefined}
            >
              {submitting ? "Creating…" : "Create Conference"}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </>
  );
};

export const addConferenceAction: ActionManifest = {
  id: "add-conference",
  label: "Add Conference",
  icon: AddCircleOutlineIcon,
  scope: "list",
  component: AddConferenceButton,
  order: 60,
};
