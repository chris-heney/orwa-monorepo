import { useFormContext } from "react-hook-form";
import { useRegistrationOptions } from "../AppContextProvider";
import { ticketMatchesContext } from "../helpers/ticketMatchesContext";
import StepContestants from "./StepContestants";
import StepWaterContestant from "./StepWaterContestant";

/**
 * Contestant tickets (golf / fishing) → StepContestants.
 * Water Taste Test registration addons → StepWaterContestant, only when the
 * buyer opted in on the Type step ("Optional add-ons"), so a conference can
 * sell golf AND the taste test without forcing one on the other's buyers.
 */
const StepContestantRegistration = () => {
  const { TicketOptions, RegistrationAddons } = useRegistrationOptions();
  const { watch } = useFormContext();
  const wantsWaterTaste = Boolean(watch("showContestantsStep"));

  const hasContestantTickets = TicketOptions.some((ticket) =>
    ticketMatchesContext(ticket, "Contestant")
  );
  const hasContestantAddons =
    wantsWaterTaste &&
    RegistrationAddons.some((addon) => addon.context === "Contestant");

  if (!hasContestantTickets && !hasContestantAddons) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-10 text-center text-sm text-slate-500">
        No contestant registration options are available for this conference.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {hasContestantTickets && <StepContestants />}
      {hasContestantAddons && <StepWaterContestant />}
    </div>
  );
};

export default StepContestantRegistration;
