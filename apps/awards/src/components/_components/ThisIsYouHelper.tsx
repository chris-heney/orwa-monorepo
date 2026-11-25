import React, { useRef, useState } from "react";
import { Box, Button, Dialog, DialogActions, DialogContent, IconButton } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import unclesam from "../../assets/uncle-sam-wants-you.jpg";

/** Clicks on the helper text that open the easter egg. */
export const EASTER_EGG_CLICKS = 3;

/**
 * "This is YOU!" helper under the Nominator's Name heading. Easter egg: three
 * clicks open the (public-domain, 1917 J. M. Flagg) Uncle Sam poster; Escape,
 * a backdrop click, the X or the button dismiss it.
 */
const ThisIsYouHelper: React.FC = () => {
  const clicks = useRef(0);
  const [open, setOpen] = useState(false);

  const handleClick = () => {
    clicks.current += 1;
    if (clicks.current >= EASTER_EGG_CLICKS) {
      clicks.current = 0;
      setOpen(true);
    }
  };

  return (
    <>
      <p
        className="text-gray-700 text-sm mt-1 text-left font-bold select-none"
        data-testid="nominator-this-is-you"
        onClick={handleClick}
      >
        This is YOU!
      </p>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="uncle-sam-caption"
      >
        <IconButton
          aria-label="Close"
          onClick={() => setOpen(false)}
          sx={{ position: "absolute", right: 8, top: 8, bgcolor: "rgba(255,255,255,0.85)" }}
          size="small"
        >
          <CloseIcon fontSize="small" />
        </IconButton>
        <DialogContent sx={{ p: 0 }}>
          <Box
            component="img"
            src={unclesam}
            alt="Uncle Sam pointing: I want you"
            sx={{ display: "block", width: "100%", height: "auto" }}
          />
          <Box
            id="uncle-sam-caption"
            sx={{ px: 2, pt: 1.5, textAlign: "center", fontWeight: 800, fontSize: "1.25rem", color: "#1b2a4a" }}
          >
            …to finish this nomination!
          </Box>
        </DialogContent>
        <DialogActions sx={{ justifyContent: "center", pb: 2 }}>
          <Button variant="contained" onClick={() => setOpen(false)} autoFocus>
            Reporting for duty
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default ThisIsYouHelper;
