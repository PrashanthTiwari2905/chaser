// Money is integer paise everywhere. Rupees only at the edges (Claude input, display).
const INR0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const INR2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Rupees (may have decimals) -> integer paise. */
export const toPaise = (rupees: number): number => Math.round(rupees * 100);

/** Line total in paise: Math.round(quantity * unit_price * 100), with unit price already in paise. */
export const lineTotalPaise = (quantity: number, unitPricePaise: number): number =>
  Math.round(quantity * unitPricePaise);

/** "₹85,000" or "₹1,234.50" */
export function formatINR(paise: number): string {
  return paise % 100 === 0 ? INR0.format(paise / 100) : INR2.format(paise / 100);
}

/** "85000.00": plain major units with 2 decimals (UPI links). */
export const rupeesPlain = (paise: number): string => (paise / 100).toFixed(2);

/** Paise -> rupees number for JSON/editor round-trips. */
export const toRupees = (paise: number): number => paise / 100;
