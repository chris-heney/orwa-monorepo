/**
 * watersystem lifecycles: keep `membership_expiration_date` derived from the payment
 * dates (the one membership definition, `shared/membership-status`).
 */
import { membershipExpirationLifecycles } from "../../../../utils/membership-expiration";

export default membershipExpirationLifecycles("api::watersystem.watersystem");
