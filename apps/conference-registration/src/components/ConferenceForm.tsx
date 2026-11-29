import { Divider, Modal } from "@mui/material";
import { useContext, useMemo } from "react";
import FormStepper from "./FormStepper";
import {
  ConferenceId,
  useEntryPayload,
  useExtraDetails,
  useFormSubmitted,
  usePriceTier,
  useRegistrationOptions,
  useRegistrationSource,
  useStepContext,
  useUserContext,
} from "../AppContextProvider";
import StepNavigation from "./StepNavigation";
import { Form, NotifyProvider } from "mj-react-form-builder";
import { defaultPayload, ITicketPayload } from "../types/types";
import Loading from "./Loading";
import EntryListSidebar from "../entries/EntryListSidebar";
import { sanitizeRegistrationExtras } from "../helpers/sanitizeRegistrationExtras";
import { useEntryList } from "../providers/EntryListProvider";
import { loadWizardDraft } from "../helpers/wizardPersistence";
import { applyTicketPricing } from "../helpers/applyTicketPricing";
import WizardStateSync from "./WizardStateSync";
import { ValidationHighlightProvider } from "../helpers/validationHighlight";
import { isRegistrationOpen } from "../helpers/isRegistrationOpen";

const ConferenceForm = () => {
  const { steps, setStepIndex, stepIndex } = useStepContext();
  const { isOpen, extraDetails, setExtraDetails, setIsOpen } =
    useExtraDetails();
  const registrationSource = useRegistrationSource();
  const priceTier = usePriceTier();
  const conferenceId = useContext(ConferenceId);
  const { isLoading, ConferenceOptions, ExtraOptions } =
    useRegistrationOptions();
  const { isAdminView, isLoggedIn, isTestMode } = useUserContext();
  const { submitted } = useFormSubmitted();
  const { entryPayload } = useEntryPayload();
  const { sidebarVisible, setSidebarVisible } = useEntryList();

  const wizardDraft = useMemo(
    () =>
      loadWizardDraft(
        String(conferenceId ?? "2"),
        registrationSource || "online"
      ),
    [conferenceId, registrationSource]
  );

  // Handle loading state
  if (isLoading) {
    return <Loading />;
  }

  const formDefaults = entryPayload
    ? sanitizeRegistrationExtras(
        { ...entryPayload, conference: conferenceId ?? entryPayload.conference },
        ExtraOptions
      )
    : {
        ...defaultPayload,
        ...(wizardDraft?.values ?? {}),
        // A draft keeps each ticket's price from when it was saved; re-price
        // so ticket cards and step totals match checkout at today's tier.
        ...(Array.isArray(wizardDraft?.values?.tickets)
          ? {
              tickets: applyTicketPricing(
                wizardDraft.values.tickets as ITicketPayload[],
                Array.isArray(wizardDraft.values.booths)
                  ? wizardDraft.values.booths.length
                  : 0,
                priceTier,
                ExtraOptions
              ),
            }
          : {}),
        // Always bind to the current conference from the URL.
        conference: conferenceId,
      };

  const formAvailable =
    isRegistrationOpen(ConferenceOptions.status, registrationSource) ||
    isTestMode ||
    isAdminView;

  return formAvailable ? (
    <NotifyProvider>
      <main className="flex flex-col text-center">
        {/* Form Stepper */}
        <FormStepper stepIndex={stepIndex} setStepIndex={setStepIndex} />

        <Divider className="my-4" />

        {/* Active Step */}
        <section className="min-h-96">
          <Form
            defaultValues={formDefaults}
          >
            <ValidationHighlightProvider clearOn={stepIndex}>
              <WizardStateSync />
              <div className="gap-4 grid grid-cols-12 align-middle p-5">
                <div
                  className={`${
                    isLoggedIn && isAdminView && sidebarVisible
                      ? "col-span-9"
                      : "col-span-12"
                  }`}
                >
                  {isLoggedIn && isAdminView && !sidebarVisible && (
                    <div className="mb-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => setSidebarVisible(true)}
                        className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        Show Notifications
                      </button>
                    </div>
                  )}
                  {steps.filter((step) => step.active)[stepIndex]?.component}
                </div>
                {isLoggedIn && isAdminView && sidebarVisible && (
                  <EntryListSidebar />
                )}
              </div>
              {!submitted && <StepNavigation />}
            </ValidationHighlightProvider>
          </Form>
        </section>

        {/* Extra Details Modal */}
        <Modal
          open={isOpen}
          onClose={() => {
            setExtraDetails("");
            setIsOpen(false);
          }}
          style={{
            zIndex: 9999,
          }}
          disableAutoFocus
        >
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-white border-2 border-black rounded-lg shadow-lg w-full max-w-xl">
            {/* Exit Button */}
            <button
              onClick={() => {
                setExtraDetails("");
                setIsOpen(false);
              }}
              className="absolute top-2 right-2 text-2xl text-black transform hover:scale-110 hover:text-gray-400 transition-transform duration-200 ease-in-out"
            >
              &times;
            </button>
            <div className="p-4">
              <div
                className="text-justify fetched-html-content"
                dangerouslySetInnerHTML={{ __html: extraDetails }}
              />
            </div>
          </div>
        </Modal>
      </main>
    </NotifyProvider>
  ) : (
    <div className="h-screen p-3 flex justify-center items-center -mt-20">
      {/* Handle "Kiosk Registration" */}
      {ConferenceOptions.status === "Kiosk Registration" &&
        registrationSource === "online" && (
          <div className="text-center">
            <h1 className="text-3xl font-bold">
              Online Registration is currently closed
            </h1>
            <p className="text-xl mt-2">
              Please go through the kiosk to register
            </p>
            <a
              href={`https://orwa.org/conference-registration?conference_id=${conferenceId}&source=kiosk`}
              className="text-blue-500 underline mt-4 text-xl"
            >
              Go to Kiosk
            </a>
          </div>
        )}

      {/* Handle "Online Registration Closed" or "Coming Soon" */}
      {(ConferenceOptions.status === "Closed" ||
        ConferenceOptions.status === "Archived" ||
        ConferenceOptions.status === "Cancelled" ||
        ConferenceOptions.status === "Online Registration Closed" ||
        ConferenceOptions.status === "Coming Soon") && (
        <div className="container mx-auto max-w-3xl px-4 py-8">
          {ConferenceOptions.closed_message ? (
            // <div
            //   className="text-center"
            //   dangerouslySetInnerHTML={{
            //     __html: ConferenceOptions.closed_message,
            //   }}
            // />
            <h1 className="text-xl font-bold text-center max-w-5xl text-wrap">
              {ConferenceOptions.closed_message}
            </h1>
          ) : (
            <h1 className="text-xl font-bold text-center">
              {/* Fallback when the conference has no closed_message: keyed on the
                  event's slug, which is the same every year (ids change yearly). */}
              {ConferenceOptions.slug?.includes("annual-meeting") &&
                "Online registration is closed until February."}
              {ConferenceOptions.slug?.includes("equipment-expo") &&
                "Online registration is closed, however attendees and additional Vendor Reps can still register at the event for $100 each."}
              {ConferenceOptions.slug?.includes("fall-conference") &&
                "Online registration is closed, however attendees and additional Reps can still register at the event for $150 each."}
            </h1>
          )}
        </div>
      )}
    </div>
  );
};

export default ConferenceForm;
