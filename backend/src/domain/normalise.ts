/**
 * Small, deterministic clean-ups for words that customers print instead of the code SAP wants.
 * The document stays the authority: extraction keeps what the model read (FieldExtraction), and these
 * turn it into the form the rest of the system uses. Nothing here guesses: a word it does not know
 * comes back as null, so the caller can leave the value alone or ask a person.
 */

/** Words, abbreviations and symbols that mean exactly one currency. "$" is left out: it is several. */
const CURRENCY_WORDS: Record<string, string> = {
  rupee: 'INR', rupees: 'INR', rs: 'INR', 'rs.': 'INR', inr: 'INR', '₹': 'INR', 'indian rupee': 'INR', 'indian rupees': 'INR',
  'us dollar': 'USD', 'us dollars': 'USD', 'u.s. dollar': 'USD', 'u.s. dollars': 'USD', 'united states dollar': 'USD', usd: 'USD',
  euro: 'EUR', euros: 'EUR', '€': 'EUR', eur: 'EUR',
  pound: 'GBP', pounds: 'GBP', 'pound sterling': 'GBP', 'british pound': 'GBP', '£': 'GBP', gbp: 'GBP',
  'singapore dollar': 'SGD', 'singapore dollars': 'SGD', sgd: 'SGD',
  'australian dollar': 'AUD', 'australian dollars': 'AUD', aud: 'AUD',
  yen: 'JPY', '¥': 'JPY', 'japanese yen': 'JPY', jpy: 'JPY',
  dirham: 'AED', dirhams: 'AED', aed: 'AED',
};

/**
 * The 3-letter ISO 4217 code for what the customer wrote ("Rupee", "Rs.", "₹", "US Dollar"), or null when
 * it is not one this knows. A value that is already three letters is returned upper-cased: whether that
 * code is a real currency is for SAP and the validator, as before.
 */
export function normaliseCurrency(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const s = raw.trim();
  if (s === '') return null;
  const known = CURRENCY_WORDS[s.toLowerCase().replace(/\s+/g, ' ')];
  if (known) return known;
  return /^[A-Za-z]{3}$/.test(s) ? s.toUpperCase() : null;
}

/** "NOS=ST,NUM=ST" as a lookup table (keys upper-cased). Entries that are not NAME=VALUE are ignored. */
export function parseUomMap(spec: string | null | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of (spec ?? '').split(',')) {
    const [from, to] = part.split('=').map((s) => s.trim());
    if (from && to) map[from.toUpperCase()] = to;
  }
  return map;
}

/**
 * The unit SAP knows. Customers print "NOS" or "NUM" for pieces, which SAP's unit table does not have;
 * the map (setting SAP_UOM_MAP) says what each becomes. A unit not in the map is sent as it was written.
 */
export function mapUom(raw: string | null | undefined, map: Record<string, string>): string | null | undefined {
  if (raw == null) return raw;
  const key = raw.trim().replace(/\.$/, '').toUpperCase();
  return map[key] ?? raw;
}

/**
 * A PO number is one token. A space in the middle, or something very long, usually means text that is
 * not part of it got read in with it (a stamp or seal printed over the number, a label beside it).
 */
export function looksLikeGarbledPoNumber(raw: string | null | undefined): boolean {
  const s = (raw ?? '').trim();
  if (s === '') return false;
  return /\s/.test(s) || s.length > 30;
}
