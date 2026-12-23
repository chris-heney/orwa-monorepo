import { AdminOptions } from "../../membership-forms/types";
import { 
  IContactEntity, 
  IAttendeeEntity, 
  ITicketPayload, 
  IExtraEntity,
  ISponsorEntity,
} from "../types";
import { findOneById } from "../../../utils/document-compat";
import { coerceToSchema } from "../../../utils/coerce-to-schema";
import { withContestantRestCreate } from "../../conference-contestant/services/contestant-lifecycle-context";
import { shouldUseAuthorizeNetTestMode } from "../helpers/payment-mode";
import {
  assertEligiblePreviousRegistration,
  buildAttachedRegistrationUpdate,
} from "../helpers/previous-registration";
import {
  assertSourcePersonOnRegistration,
  partitionContestantLines,
  sharePaymentAmount,
} from "../helpers/contestant-fanout";
import {
  normalizeSponsorAmounts,
  SponsorAmountError,
  type SponsorshipCatalogRow,
} from "../helpers/normalizeSponsors";
import { toMediaId } from "../helpers/mediaId";
import {
  conferenceNotificationRecipients,
  conferenceNotificationSubject,
} from "../helpers/conferenceEmail";
import {
  assertGolfCapacity,
  ContestantCapacityError,
  countsAgainstGolfCapacity,
  golferCount,
  golfCapacityMessage,
  isContestantTicket,
} from "../helpers/contestant-capacity";
import {
  TicketVerificationError,
  verifyRegistrationTickets,
} from "../helpers/ticket-verification";
import { conferenceCycleYear } from "../helpers/conference-cycle-year";
import {
  ExtraVerificationError,
  verifyRegistrationExtras,
} from "../helpers/extra-verification";
import { isFinalStatus } from "../../conference/helpers/conference-series";
import { PriceTier, priceFor, resolvePriceTier } from "../helpers/price-tier";

/**
 * Conference webhook controller
 */

// Extras with `requires_selection` (e.g. "Free T-Shirt" → Shirt Size) ship the
// chosen option in an `extra_selections` map keyed by extra id. Resolve it for
// one extra, returning null when nothing (or blank) was chosen.
const selectionFor = (
  selections: unknown,
  extraId: unknown
): string | null => {
  if (!selections || typeof selections !== "object") return null;
  const raw = (selections as Record<string, unknown>)[String(extraId)];
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
};

type GolfReservation = {
  reserved: number;
  consumed: number;
  markConsumed: (count?: number) => void;
  release: () => Promise<void>;
};

const noGolfReservation = (): GolfReservation => ({
  reserved: 0,
  consumed: 0,
  markConsumed: () => undefined,
  release: async () => undefined,
});

const safeRegistrationErrorResponse = (
  error: unknown,
  paymentCompleted: boolean
) => {
  const controlledMessage =
    error instanceof ContestantCapacityError
      ? error.message
      : paymentCompleted
        ? "Registration did not complete, but payment may have succeeded. Please contact ORWA before trying again."
        : "Registration could not be completed. Please review the form and try again, or contact ORWA for help.";

  return {
    result: "error",
    message: controlledMessage,
    ...(paymentCompleted ? { paymentMayHaveSucceeded: true } : {}),
  };
};

export default ({ strapi }) => {
  const service = strapi.service("api::conference-webhook.conference-webhook");
  // Read the clock per call: a value captured at boot goes stale across Jan 1.
  const currentYear = () => new Date().getFullYear();

  return {
    /**
     * Registration
     * Conference Registrations can come from different source and different contexts.
     * @param ctx Koa Context
     * @param next Koa Next
     */
    registration: async (ctx, next) => {
      ctx.body = "ok";
      let golfReservation = noGolfReservation();
      let paymentCompleted = false;

      console.log("↓ ↓ ↓ ↓ ↓ ↓ ↓ ↓ ↓ ↓ Starting Registration ↓ ↓ ↓ ↓ ↓ ↓ ↓ ↓ ↓ ↓");

      try {
        const {
          booths,
          conference,
          organization,
          registrant,
          registration_type,
          paymentType,
          paymentData,
          tickets,
          sponsors,
          registrationSource,
          nonMemberFee, // agency false and memberType Non Member
          registrationAddonIds,
          registrationExtrasIds,
          registration_extra_selections,
          team,
          logo,
          watersystem,
          adminOptions,
          vendor_participation_acknowledgement,
          accepted_terms,
          contestant_already_registered,
          previous_registration_id,
          test,
        } = ctx.request.body;

        // Get conference data
        const conferenceData = await findOneById("api::conference.conference", conference, {
          populate: "*"
        });
        const eventYear = conferenceCycleYear(conferenceData, currentYear());

        // Each conference row is one year of an event; once it is Archived or
        // Cancelled it is history. Public checkouts (stale tabs, old kiosk links)
        // must not add to it. Admin View may still record a late entry.
        if (isFinalStatus(conferenceData?.status) && !adminOptions) {
          strapi.log?.warn?.(
            `[conference-webhook] refused registration for ${conferenceData?.status} conference ${conferenceData?.id}`
          );
          ctx.body = {
            result: "error",
            message: `Registration for ${eventYear} ${conferenceData?.name ?? "this conference"} is closed.`,
          };
          return;
        }
        // Early (price_online) vs event pricing: the source alone is not enough
        // once the conference's online_registration_end date has passed.
        const priceTier: PriceTier = resolvePriceTier(
          registrationSource,
          conferenceData?.online_registration_end
        );

        // Reload every line's ticket from the DB (not the browser): refuse
        // tickets not sold for this conference and golf outside online
        // registration, and normalise name/context before capacity counting.
        try {
          await verifyRegistrationTickets(
            strapi,
            tickets,
            Number(conferenceData?.id ?? conference),
            registrationSource
          );
          await verifyRegistrationExtras(
            strapi,
            { tickets, booths, registrationExtrasIds, registrationAddonIds },
            Number(conferenceData?.id ?? conference)
          );
        } catch (err) {
          if (
            err instanceof TicketVerificationError ||
            err instanceof ExtraVerificationError
          ) {
            strapi.log?.warn?.(
              `[conference-webhook] ticket / extra verification rejected (conference=${conference}, source=${registrationSource}): ${err.message}`
            );
            ctx.body = { result: "error", message: err.message };
            return;
          }
          throw err;
        }

        const isContestantOnlyCheckout = registration_type === "Contestant";
        const contestantTickets: ITicketPayload[] = (tickets ?? []).filter(
          (ticket: ITicketPayload) => isContestantTicket(ticket)
        );

        // Legacy cart-level attach → stamp onto lines missing per-line ids.
        if (
          isContestantOnlyCheckout &&
          contestant_already_registered === "Yes" &&
          previous_registration_id != null
        ) {
          for (const ticket of contestantTickets) {
            if (ticket.previous_registration_id == null) {
              ticket.previous_registration_id = previous_registration_id;
            }
          }
        }

        const { attachGroups, standalone: standaloneContestants } =
          partitionContestantLines(contestantTickets);

        // Validate all attach targets before charging.
        const loadedAttachRegistrations = new Map<string, any>();
        if (isContestantOnlyCheckout) {
          for (const [attachId, lines] of attachGroups) {
            const previousRegistration = assertEligiblePreviousRegistration(
              await findOneById(
                "api::conference-registration.conference-registration",
                attachId,
                { populate: "*" }
              ),
              conference,
              eventYear
            );
            for (const line of lines) {
              // Legacy attach without source_ticket_id still allowed until UI ships.
              if (line.source_ticket_id != null) {
                assertSourcePersonOnRegistration(
                  previousRegistration,
                  line.source_ticket_id
                );
              }
            }
            loadedAttachRegistrations.set(attachId, previousRegistration);
          }

          const firstAttach = loadedAttachRegistrations.values().next().value;
          if (firstAttach?.organization) {
            ctx.request.body.organization = firstAttach.organization;
          }
        }

        const paymentOrganization =
          loadedAttachRegistrations.values().next().value?.organization ??
          organization;

        // Resolve sponsor amounts against the catalog before charging.
        // Mutate the original `sponsors` array in place so all downstream
        // handlers (payment total, handleSponsors, registration relations)
        // see the resolved amounts.
        if (Array.isArray(sponsors) && sponsors.length > 0) {
          try {
            const catalogById = new Map<string, SponsorshipCatalogRow>();
            for (const sponsor of sponsors) {
              const key = String(sponsor.id);
              if (catalogById.has(key)) continue;
              const row = await findOneById(
                "api::conference-sponsorship.conference-sponsorship",
                sponsor.id
              );
              if (row) catalogById.set(key, row as SponsorshipCatalogRow);
            }
            const clientSponsorTotal = sponsors.reduce(
              (sum, s) => sum + (Number(s.amount) || 0),
              0
            );
            const normalizedSponsors = normalizeSponsorAmounts(
              sponsors,
              catalogById
            ) as ISponsorEntity[];
            sponsors.splice(0, sponsors.length, ...normalizedSponsors);
            ctx.request.body.sponsors = sponsors;

            const sponsorTotal = sponsors.reduce(
              (sum, s) => sum + (Number(s.amount) || 0),
              0
            );
            if (
              paymentData?.amount != null &&
              Number.isFinite(clientSponsorTotal) &&
              Number.isFinite(Number(paymentData.amount))
            ) {
              const delta = sponsorTotal - clientSponsorTotal;
              if (Math.abs(delta) > 0.001) {
                paymentData.amount = Number(
                  (Number(paymentData.amount) + delta).toFixed(2)
                );
              }
            }
          } catch (err) {
            if (err instanceof SponsorAmountError) {
              await reportFailure(ctx.request.body, err, "sponsor-amount");
              ctx.body = {
                result: "error",
                message: err.message,
              };
              return;
            }
            throw err;
          }
        }

        let registrationId: number | string | undefined;

        // Only proceed with new registration if not a resubmission or no admin options
        if ((adminOptions && adminOptions.resubmit) || !adminOptions) {
          // Authoritative golf-capacity reservation. Client checks alone
          // oversold the 2026 Fall golf tournament; reserve atomically BEFORE
          // charging the card or creating records, then release on critical
          // failure. Null capacity remains uncapped.
          const requestedGolfers = golferCount(tickets);
          if (requestedGolfers > 0) {
            try {
              golfReservation = await reserveGolfCapacity(conferenceData, requestedGolfers);
            } catch (err) {
              if (err instanceof ContestantCapacityError) {
                console.warn(
                  "[conference-webhook] golf capacity rejected:",
                  err.message
                );
                strapi.log?.warn?.(
                  `[conference-webhook] golf capacity rejected (conference=${conference}, requested=${requestedGolfers}, available=${conferenceData?.available_contestants}): ${err.message}`
                );
                ctx.body = {
                  result: "error",
                  message: err.message,
                };
                return;
              }
              throw err;
            }
          }

          // Log form data
          await service.logFormData(ctx.request.body, "conference-registration");

          // Process payment if payment type is Card
          if (paymentType === "Card") {
            const testMode = shouldUseAuthorizeNetTestMode({
              nodeEnv: strapi.config.environment ?? process.env.NODE_ENV,
              email: registrant?.email,
              test,
            });
            const authorizeNetResponse = await service.processPayment(
              paymentData, 
              registrant, 
              paymentOrganization,
              testMode
            );

            if (authorizeNetResponse.messages.resultCode !== "Ok") {
              await releaseGolfReservation(
                golfReservation,
                ctx.request.body,
                "payment",
                conference
              );
              await reportFailure(
                ctx.request.body,
                authorizeNetResponse.messages.message?.[0]?.text ??
                  "Authorize.net returned a non-Ok result",
                "payment"
              );
              ctx.body = {
                result: "error",
                message: authorizeNetResponse.messages.message[0].text,
                data: authorizeNetResponse,
              };
              return;
            }
            paymentCompleted = true;

            // Create transaction record
            await strapi.documents("api::conference-transaction.conference-transaction").create({
              data: {
                email: registrant.email,
                auth_code: authorizeNetResponse.transactionResponse.authCode,
                transaction_id: authorizeNetResponse.transactionResponse.transId,
                network_trans_id: authorizeNetResponse.transactionResponse.networkTransId,
              },
            });
          }

          // Handle registrant as contact
          console.log("-------------------------------------------------------------");
          console.log("REGISTRANT", registrant);

          const { user_base } = service.getConstants();
          const registrantContact = await service.getContact(
            registrant.email,
            {
              first: registrant.first,
              last: registrant.last,
              email: registrant.email,
              phone: registrant.phone,
            },
            {
              ...user_base,
              username: registrant.email,
              email: registrant.email,
              password: btoa(registrant.email),
            }
          );

          console.log("- Registrant:", JSON.stringify(registrantContact));
          console.log("-------------------------------------------------------------");

          // Process registration add-ons and extras
          const selectedRegistrationAddons = await service.fetchRegistrationAddonData(
            conference,
            registrationAddonIds
          );

          const extrasData = await service.fetchExtrasData(
            conference,
            registrationExtrasIds
          );

          // Format registration add-ons and extras
          const registrationAddons = selectedRegistrationAddons.map(
            (addon, index) => ({
              key: addon.name + " " + index,
              value: priceFor(addon, priceTier).toString(),
              label: addon.name,
              addon: addon.id,
            })
          );

          const extras = extrasData.map((extra) => ({
            key: extra.name,
            value: priceFor(extra, priceTier).toString(),
            label: extra.name,
            selection: selectionFor(registration_extra_selections, extra.id),
            item: extra.id,
          }));

          // Update quantities
          if (registrationAddons?.length > 0) {
            await service.handleSubractRegistrationAddonsAvailable(selectedRegistrationAddons);
          }
          
          if (registrationExtrasIds?.length > 0) {
            await service.handleSubractExtrasAvailable(extras);
          }

          const items = extras.concat(registrationAddons);

          let contestantIds: number[] = [];

          if (isContestantOnlyCheckout) {
            // Mixed cart: attach groups update existing regs; standalone lines
            // create one Contestant registration. Reg-level extras ride with
            // standalone, or the first attach group if there is no standalone.
            let regLevelItems = items;
            for (const [attachId, lines] of attachGroups) {
              const previousRegistration =
                loadedAttachRegistrations.get(attachId);
              const attachItems =
                standaloneContestants.length === 0 &&
                regLevelItems.length > 0 &&
                attachId === [...attachGroups.keys()][0]
                  ? regLevelItems
                  : [];
              if (attachItems === regLevelItems) {
                regLevelItems = [];
              }
              await strapi
                .documents(
                  "api::conference-registration.conference-registration"
                )
                .update({
                  documentId: previousRegistration.documentId,
                  data: coerceToSchema(
                    "api::conference-registration.conference-registration",
                    buildAttachedRegistrationUpdate(
                      previousRegistration,
                      sharePaymentAmount(lines),
                      attachItems
                    )
                  ),
                });
              const ids = await handleContestants(
                lines,
                conference,
                previousRegistration.id,
                priceTier,
                previousRegistration.organization,
                conferenceData,
                golfReservation,
                eventYear
              );
              contestantIds = contestantIds.concat(ids);
              registrationId = previousRegistration.id;
            }

            if (standaloneContestants.length > 0) {
              const newRegistration = await strapi
                .documents(
                  "api::conference-registration.conference-registration"
                )
                .create({
                  data: coerceToSchema(
                    "api::conference-registration.conference-registration",
                    {
                      conference,
                      year: eventYear,
                      registration_date: new Date(),
                      registrant: registrantContact.id,
                      total: sharePaymentAmount(standaloneContestants),
                      payment_method:
                        paymentType === "Card" ? "Card" : paymentType,
                      type: registration_type,
                      organization,
                      sponsorships: (sponsors ?? []).map(
                        (sponsor: ISponsorEntity) => sponsor.id
                      ),
                      address: {
                        street: paymentData?.billingAddress?.address,
                        city: paymentData?.billingAddress?.city,
                        state: paymentData?.billingAddress?.state,
                        zip: paymentData?.billingAddress?.zip,
                      },
                      non_member_fee: nonMemberFee ? true : false,
                      vendor_participation_acknowledgement:
                        vendor_participation_acknowledgement ? true : false,
                      accepted_terms: Array.isArray(accepted_terms)
                        ? accepted_terms
                        : [],
                      items: regLevelItems,
                      registration_source: registrationSource ?? "online",
                    }
                  ),
                });
              console.log("- Registration:", JSON.stringify(newRegistration));
              console.log("-------------------------------------------------------------");
              registrationId = newRegistration.id;
              const ids = await handleContestants(
                standaloneContestants,
                conference,
                registrationId,
                priceTier,
                organization,
                conferenceData,
                golfReservation,
                eventYear
              );
              contestantIds = contestantIds.concat(ids);
            }

            if (team && contestantIds.length > 0 && registrationId != null) {
              await handleTeamCreation(
                team,
                conference,
                registrationId,
                contestantIds,
                eventYear
              );
            }
          } else {
          // The reduced contestant tier is an add-on to an existing
          // Attendee/Vendor registration. Only standalone Contestant purchases
          // create a new parent registration.
          const newRegistration = await strapi
                .documents(
                  "api::conference-registration.conference-registration"
                )
                .create({
                  // Strapi 5 validates payload types strictly (v4 silently coerced);
                  // kiosk/admin flows send strings for numeric fields and vice versa.
                  data: coerceToSchema(
                    "api::conference-registration.conference-registration",
                    {
                      conference,
                      year: eventYear,
                      registration_date: new Date(),
                      registrant: registrantContact.id,
                      total: paymentData.amount,
                      payment_method:
                        paymentType === "Card" ? "Card" : paymentType,
                      type: registration_type,
                      organization,
                      sponsorships: (sponsors ?? []).map(
                        (sponsor: ISponsorEntity) => sponsor.id
                      ),
                      address: {
                        street: paymentData?.billingAddress?.address,
                        city: paymentData?.billingAddress?.city,
                        state: paymentData?.billingAddress?.state,
                        zip: paymentData?.billingAddress?.zip,
                      },
                      non_member_fee: nonMemberFee ? true : false,
                      vendor_participation_acknowledgement:
                        vendor_participation_acknowledgement ? true : false,
                      accepted_terms: Array.isArray(accepted_terms)
                        ? accepted_terms
                        : [],
                      items,
                      registration_source: registrationSource ?? "online",
                    }
                  ),
                });

          console.log("- Registration:", JSON.stringify(newRegistration));
          console.log("-------------------------------------------------------------");

          registrationId = newRegistration.id;

          // Downstream writes must not abort the confirmation email / invoice.
          // BancFirst's Sponsor-only invoice (Aug 19) created four registrations
          // then died in handleSponsors on an un-uploaded logo blob — no email.
          await runSafely(
            "water-taste-test",
            () =>
              handleWaterTasteTestContestants(
                registrationAddons,
                registrant,
                conference,
                organization,
                watersystem,
                registrationId,
                eventYear
              ),
            ctx.request.body
          );

          if ((sponsors ?? []).length > 0) {
            await runSafely(
              "sponsors",
              () =>
                handleSponsors(
                  sponsors,
                  conference,
                  registrationId,
                  registrant,
                  organization,
                  logo,
                  eventYear
                ),
              ctx.request.body
            );
          }

          await runSafely(
            "attendees",
            () =>
              handleAttendees(
                tickets,
                conference,
                registrationId,
                priceTier,
                organization,
                eventYear
              ),
            ctx.request.body
          );

          await runSafely(
            "booths",
            () =>
              handleBooths(
                booths,
                conference,
                registrationId,
                organization,
                conferenceData,
                priceTier,
                eventYear
              ),
            ctx.request.body
          );

          contestantIds = await handleContestants(
            tickets,
            conference,
            registrationId,
            priceTier,
            organization,
            conferenceData,
            golfReservation,
            eventYear
          );

          if (team && contestantIds.length > 0) {
            await runSafely(
              "team",
              () =>
                handleTeamCreation(
                  team,
                  conference,
                  registrationId,
                  contestantIds,
                  eventYear
                ),
              ctx.request.body
            );
          }
          }
        }

        if (paymentType === "Invoice" && registrationId != null) {
          await runSafely(
            "invoice",
            () =>
              createConferenceInvoice({
                registrationId,
                paymentData,
                registrant,
                organization,
                paymentType,
                body: ctx.request.body,
                year: eventYear,
              }),
            ctx.request.body
          );
        }

        await handleEmailNotifications(
          ctx,
          conferenceData,
          adminOptions
        );

        console.log("↑ ↑ ↑ ↑ ↑ ↑ ↑ ↑ ↑ ↑ Ending ↑ Registration ↑ ↑ ↑ ↑ ↑ ↑ ↑ ↑ ↑ ↑");

        ctx.body = {
          result: "success",
          message: "Registration Successful",
        };
      } catch (err) {
        console.log("Error:", err);
        console.log("Error: Details", err?.details?.errors);
        try {
          await releaseGolfReservation(
            golfReservation,
            ctx.request.body,
            "registration",
            ctx.request?.body?.conference
          );
        } catch {
          // Release failures are reported inside releaseGolfReservation.
          // Continue reporting the original registration failure too.
        }
        await reportFailure(ctx.request.body, err, "registration");
        ctx.body = safeRegistrationErrorResponse(err, paymentCompleted);
      }
    },
  };

  /**
   * Handles Water Taste Test Contestants
   */
  async function handleWaterTasteTestContestants(
    registrationAddons, 
    registrant, 
    conference, 
    organization, 
    watersystem, 
    registrationId,
    eventYear = currentYear()
  ) {
    if (registrationAddons.some((item) => item.label === "Water Taste Test Contestant")) {
      await strapi.documents("api::taste-test-contestant.taste-test-contestant").create({
        data: coerceToSchema("api::taste-test-contestant.taste-test-contestant", {
          conference,
          year: eventYear,
          first: registrant.first,
          last: registrant.last,
          email: registrant.email,
          phone: registrant.phone,
          organization,
          // payload may carry a full watersystem object or a bare numeric id
          watersystem: watersystem?.id ?? watersystem ?? null,
          registration: registrationId,
        }),
      });
    }
  }

  async function runSafely(
    label: string,
    fn: () => Promise<unknown>,
    body?: any
  ) {
    try {
      await fn();
    } catch (err) {
      console.error(`Registration step failed (${label}):`, err);
      // Post-payment step failures are exactly the silent lost-revenue class
      // (e.g. handleSponsors dying on an un-uploaded logo) — alert on them.
      await reportFailure(body, err, `step:${label}`);
    }
  }

  /**
   * Logs, persists, and email-alerts a webhook failure via the service.
   * Reporting must never mask the original error or break the response,
   * so any reporter failure is swallowed after being logged.
   */
  async function reportFailure(body: any, error: unknown, stage: string) {
    try {
      await service.reportWebhookFailure(body, error, stage);
    } catch (reportErr) {
      console.error(
        "[conference-webhook] failure reporting itself failed:",
        reportErr
      );
    }
  }

  function affectedRows(result: unknown): number {
    if (typeof result === "number") return result;
    if (Array.isArray(result) && typeof result[0] === "number") return result[0];
    return result ? 1 : 0;
  }

  async function reserveGolfCapacity(
    conferenceData: Record<string, any> | null | undefined,
    requestedGolfers: number
  ): Promise<GolfReservation> {
    if (requestedGolfers <= 0 || conferenceData?.available_contestants == null) {
      return noGolfReservation();
    }
    assertGolfCapacity(conferenceData.available_contestants, requestedGolfers);

    const result = await strapi.db
      .connection("conferences")
      .where({ id: conferenceData.id })
      .where("available_contestants", ">=", requestedGolfers)
      .decrement("available_contestants", requestedGolfers);

    if (affectedRows(result) !== 1) {
      const fresh = await findOneById("api::conference.conference", conferenceData.id, {
        populate: "*",
      });
      const realRemaining = Math.max(
        0,
        Math.floor(Number(fresh?.available_contestants ?? 0))
      );
      throw new ContestantCapacityError(
        golfCapacityMessage(realRemaining, requestedGolfers)
      );
    }

    let released = false;
    let consumed = 0;
    return {
      reserved: requestedGolfers,
      get consumed() {
        return consumed;
      },
      markConsumed: (count = 1) => {
        consumed = Math.min(requestedGolfers, consumed + count);
      },
      release: async () => {
        if (released) return;
        const toRelease = Math.max(0, requestedGolfers - consumed);
        if (toRelease === 0) {
          released = true;
          return;
        }
        await strapi.db
          .connection("conferences")
          .where({ id: conferenceData.id })
          .increment("available_contestants", toRelease);
        released = true;
      },
    };
  }

  async function releaseGolfReservation(
    reservation: GolfReservation,
    body: any,
    stage: string,
    conferenceId: unknown
  ) {
    try {
      await reservation.release();
    } catch (error) {
      const details = {
        conference: conferenceId,
        reserved: reservation.reserved,
        consumed: reservation.consumed,
        releaseCount: Math.max(0, reservation.reserved - reservation.consumed),
      };
      strapi.log?.error?.("[conference-webhook] golf reservation release failed", {
        ...details,
        error: error instanceof Error ? error.message : String(error),
      });
      await reportFailure(
        body,
        Object.assign(error instanceof Error ? error : new Error(String(error)), {
          details,
        }),
        `golf-reservation-release:${stage}`
      );
      throw error;
    }
  }

  async function createConferenceInvoice({
    registrationId,
    paymentData,
    registrant,
    organization,
    paymentType,
    body,
    year = currentYear(),
  }: {
    registrationId: number | string;
    paymentData: any;
    registrant: any;
    organization: string;
    paymentType: string;
    body: any;
    year?: number;
  }) {
    const { test: _testToken, ...safeData } = body ?? {};
    await strapi.documents("api::invoice.invoice").create({
      data: coerceToSchema("api::invoice.invoice", {
        amount: paymentData?.amount ?? 0,
        context: "conference-registration",
        resource: "conference-registrations",
        entity_id: registrationId,
        email:
          paymentData?.billingAddress?.email?.trim() ||
          registrant?.email ||
          "",
        company: organization,
        payment_method: paymentType === "Card" ? "Card" : "Invoice",
        data: {
          ...safeData,
          paymentData: safeData.paymentData
            ? {
                ...safeData.paymentData,
                cardNumber: null,
                expirationDate: null,
                cardCode: null,
              }
            : null,
        },
        year,
        payment_date: paymentType === "Card" ? new Date().toISOString() : null,
      }),
    });
  }

  /**
   * Handles sponsor registrations
   */
  async function handleSponsors(
    sponsors, 
    conference, 
    registrationId, 
    registrant, 
    organization, 
    logo,
    eventYear = currentYear()
  ) {
    const total = sponsors.reduce((acc, sponsor) => acc + sponsor.amount, 0);
    const logoId = toMediaId(logo);

    await strapi.documents("api::conference-sponsor.conference-sponsor").create({
      data: coerceToSchema("api::conference-sponsor.conference-sponsor", {
        conference,
        year: eventYear,
        registration: registrationId,
        phone: registrant.phone,
        email: registrant.email,
        organization: organization,
        sponsorships: sponsors.map((sponsor: ISponsorEntity) => sponsor.id),
        sponsorship_items: sponsors.map(
          (sponsor: ISponsorEntity, index: number) => ({
            key: sponsor.name + " " + index,
            value: sponsor.amount,
            label: sponsor.name,
            sponsorship: sponsor.id,
          })
        ),
        amount: total ?? 0,
        ...(logoId != null ? { logo: logoId } : {}),
      }),
    });

    // Update available sponsorships
    for (const sponsor of sponsors) {
      const sponsorData = await findOneById("api::conference-sponsorship.conference-sponsorship", sponsor.id);
      if (!sponsorData?.documentId) {
        console.error("Sponsorship catalog row missing after purchase", sponsor.id);
        continue;
      }

      await strapi.documents("api::conference-sponsorship.conference-sponsorship").update({
        documentId: sponsorData.documentId,

        data: {
          available: sponsorData.available - 1,
        }
      });
    }
  }

  /**
   * Handles attendee registrations
   */
  async function handleAttendees(
    tickets, 
    conference, 
    registrationId, 
    priceTier, 
    organization,
    eventYear = currentYear()
  ) {
    if (!tickets || tickets.length === 0) return;
    
    const { user_base } = service.getConstants();
    
    // Filter out contestants
    const attendees = tickets.filter(
      (ticket: ITicketPayload) => !isContestantTicket(ticket)
    );

    for (const ticket of attendees) {
      const selectedExtras = await service.fetchExtrasData(
        conference,
        ticket.extras
      );

      const extras: IExtraEntity[] = selectedExtras.map((extra, index) => ({
        key: extra.name + " " + index,
        value: priceFor(extra, priceTier).toString(),
        label: extra.name,
        selection: selectionFor(ticket.extra_selections, extra.id),
        item: extra.id,
      }));

      await service.handleSubractExtrasAvailable(extras);

      const attendeeContact: IContactEntity = await service.getContact(
        ticket.email,
        {
          first: ticket.first,
          last: ticket.last,
          email: ticket.email,
          phone: ticket.phone,
        },
        {
          ...user_base,
          username: ticket.email,
          email: ticket.email,
          password: btoa(ticket.email),
        }
      );

      console.log("- Attendee Contact:", JSON.stringify(ticket));

      // Create a modified attendee object with all properties
      const attendeeData: Partial<IAttendeeEntity> = {
        conference,
        year: eventYear,
        registration: registrationId,
        first: ticket.first,
        last: ticket.last,
        type: ticket.type,
        contact: attendeeContact.id,
        training_type: ticket.training_type || "None",
        organization: ticket.organization ? ticket.organization : organization,
        email: ticket.email,
        phone: ticket.phone,
        items: extras,
        conference_ticket: ticket.ticket_type.id,
        license: ticket.license,
        orwa_voting_status: ticket.orwa_voting_status,
        orwaag_voting_status: ticket.orwaag_voting_status,
        title: ticket.title,
        speaker: ticket.speaker,
        promotional_emails: ticket.promotional_emails,
      };

      const attendee = await strapi.documents("api::conference-attendee.conference-attendee").create({
        data: coerceToSchema("api::conference-attendee.conference-attendee", attendeeData),
      });

      console.log("- Attendee:", JSON.stringify(attendee));
      console.log("-------------------------------------------------------------");
    }
  }

  /**
   * Handles booth registrations
   */
  async function handleBooths(
    booths, 
    conference, 
    registrationId, 
    organization, 
    conferenceData,
    priceTier,
    eventYear = currentYear()
  ) {
    if (!booths || booths.length === 0) return;
    
    // Update available booths
    await strapi.documents("api::conference.conference").update({
      documentId: conferenceData.documentId,

      data: {
        booths_available: conferenceData.booths_available - booths.length,
      }
    });

    // Get current booths
    const currentBooths = await strapi.documents("api::conference-booth.conference-booth").findMany({
      filters: { conference, year: eventYear },
    });

    for (const [index, booth] of booths.entries()) {
      const boothNumber = currentBooths.length + index + 1;

      const selectedExtras = await service.fetchExtrasData(
        conference,
        booth.extras
      );

      const boothExtras = selectedExtras.map((extra, index) => ({
        key: extra.name + " " + index,
        value: priceFor(extra, priceTier).toString(),
        label: extra.name,
        selection: selectionFor(booth.extra_selections, extra.id),
        item: extra.id,
      }));

      await service.handleSubractExtrasAvailable(boothExtras);

      const boothData = {
        conference,
        year: eventYear,
        registration: registrationId,
        organization,
        subtotal: booth.subtotal,
        // schema type is integer; v4 accepted the stringified value, v5 does not
        booth_number: boothNumber,
        items: boothExtras,
      };

      const newBooth = await strapi.documents("api::conference-booth.conference-booth").create({
        data: coerceToSchema("api::conference-booth.conference-booth", boothData),
      });

      console.log("- Booth:", JSON.stringify(newBooth));
      console.log("-------------------------------------------------------------");
    }
  }

  /**
   * Handles contestant registrations and returns contestant IDs
   */
  async function handleContestants(
    tickets, 
    conference, 
    registrationId, 
    priceTier, 
    organization,
    conferenceData,
    golfReservation: GolfReservation = noGolfReservation(),
    eventYear = currentYear()
  ) {
    if (!tickets) return [];
    
    const contestants = tickets.filter((ticket: ITicketPayload) =>
      isContestantTicket(ticket)
    );
    
    if (contestants.length === 0) return [];

    const contestantIds: number[] = [];

    // Process sequentially so reservation settlement is deterministic: each
    // persisted golfer marks one reserved slot consumed before the next write.
    for (const contestant of contestants as ITicketPayload[]) {
      const selectedExtras = await service.fetchExtrasData(
        conference,
        contestant.extras
      );
      // Quantity extras (e.g. Mulligans) arrive as repeated IDs in
      // contestant.extras. fetchExtrasData de-dupes via $in — expand back to
      // one field-meta row per unit so the Contestants grid can show (xN).
      // findMany is untyped here; annotate so Map values aren't `unknown`.
      const extrasById = new Map<number, any>(
        selectedExtras.map((extra: any) => [extra.id, extra])
      );
      const contestantExtras = (contestant.extras || [])
        .map((extraId, index) => {
          const extra = extrasById.get(extraId);
          if (!extra) return null;
          return {
            key: extra.name + " " + index,
            value:
              priceFor(extra, priceTier).toString(),
            label: extra.name,
            selection: selectionFor(contestant.extra_selections, extra.id),
            item: extra.id,
          };
        })
        .filter(Boolean);

      const newContestant = {
        conference,
        year: eventYear,
        registration: registrationId,
        first: contestant.first,
        last: contestant.last,
        organization: organization,
        email: contestant.email,
        phone: contestant.phone,
        conference_ticket: contestant.ticket_type.id,
        type: contestant.type,
        fee: contestant.price,
        items: contestantExtras,
      };

      const contestantEntity = await withContestantRestCreate(() =>
        strapi.documents("api::conference-contestant.conference-contestant").create({
          data: coerceToSchema("api::conference-contestant.conference-contestant", newContestant),
        })
      );

      if (countsAgainstGolfCapacity(contestant)) {
        contestantIds.push(contestantEntity.id);
        golfReservation.markConsumed(1);
      }

      console.log("- Contestant:", JSON.stringify(contestantEntity));
      console.log("-------------------------------------------------------------");
    }

    return contestantIds;
  }

  /**
   * Creates a team with the given contestants
   */
  async function handleTeamCreation(
    team, 
    conference, 
    registrationId, 
    contestantIds,
    eventYear = currentYear()
  ) {
    console.log("Creating team with contestantIds:", contestantIds);
    
    const newTeam = await strapi.documents("api::conference-team.conference-team").create({
      data: coerceToSchema("api::conference-team.conference-team", {
        conference,
        year: eventYear,
        registration: registrationId,
        name: team,
        contestants: contestantIds,
      }),
    });

    console.log("- Team:", JSON.stringify(newTeam));
    console.log("-------------------------------------------------------------");
  }

  /**
   * Handles email notifications
   */
  async function handleEmailNotifications(
    ctx, 
    conferenceData, 
    adminOptions
  ) {
    const html = await service.generateEmailHTML(ctx); // Full HTML generation in the service

    const { registrant, paymentType, paymentData, sponsors, organization } =
      ctx.request.body;
    const subject = conferenceNotificationSubject({
      conferenceName: conferenceData.name,
      organization,
      paymentType,
      hasSponsors: Array.isArray(sponsors) && sponsors.length > 0,
    });

    const sendOne = async (
      to: string,
      from: string
    ) => {
      try {
        await strapi.plugins["email"].services.email.send({
          to,
          from,
          subject,
          html,
        });
        try {
          await strapi.documents("api::email-log.email-log").create({
            data: { html, to, from },
          });
        } catch (logErr) {
          console.error("email-log write failed:", logErr);
        }
      } catch (err) {
        // No email alert here — if the mailer is failing, the alert email
        // would fail the same way. Tagged log line is the alert channel.
        console.error(`Conference email failed (${to}):`, err);
        strapi.log?.error?.(
          `[conference-webhook] Confirmation email failed (to=${to}): ${err?.message ?? err}`
        );
      }
    };

    // Developer copy is best-effort and must not block office/registrant mail.
    await sendOne("marcosje2005@gmail.com", "website@orwa.org");

    if (adminOptions) {
      const { registrantNotification, adminNotification, customEmail } = adminOptions as AdminOptions;

      if (customEmail) {
        for (const email of (customEmail as string).split(",")) {
          const trimmed = email.trim();
          if (trimmed) await sendOne(trimmed, "website@orwa.org");
        }
        return;
      }

      if (registrantNotification && registrant?.email) {
        await sendOne(registrant.email, "office@orwa.org");
      }

      if (adminNotification) {
        await sendOne("office@orwa.org", "website@orwa.org");
      }
      return;
    }

    const recipients = conferenceNotificationRecipients({
      registrantEmail: registrant?.email,
      billingEmail: paymentData?.billingAddress?.email,
      conferenceRecipient: conferenceData?.recipient_email,
    });

    for (const to of recipients) {
      await sendOne(
        to,
        to === "office@orwa.org" ? "website@orwa.org" : "office@orwa.org"
      );
    }
  }
};
