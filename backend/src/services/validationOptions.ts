import { env } from '../config/env.js';
import type { ValidationOptions } from '../domain/validation.js';
import { REQUIRED_HEADER_FIELDS } from '../domain/types.js';

/**
 * Which header fields a PO must have, for the way this deployment sends orders to SAP. The SAP team's own
 * file (sap_flat) has no customer column, and real customer POs often carry only the supplier's code at the
 * customer, not the customer's own; so there the customer code is read when it is printed and not demanded.
 * The other layouts carry the customer code to SAP, so it stays required for them.
 */
export function validationOptions(): ValidationOptions {
  return {
    requiredHeader:
      env.CSV_LAYOUT === 'sap_flat' ? REQUIRED_HEADER_FIELDS.filter((f) => f !== 'customerCode') : REQUIRED_HEADER_FIELDS,
  };
}
