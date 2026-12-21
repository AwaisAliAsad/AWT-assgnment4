/**
 * Intent registry - the contract between understanding and execution.
 *
 * `required` drives the clarification loop: if a required slot is missing the
 * assistant asks a question instead of recording a wrong transaction, which is
 * exactly what the problem statement asks for.
 */
export const INTENTS = {
  record_sale: {
    usesProduct: true, usesParty: true, usesMoney: true,
    required: ['product', 'qty'], softRequired: ['amount'],
  },
  record_purchase: {
    usesProduct: true, usesParty: true, usesMoney: true,
    required: ['product', 'qty'], softRequired: ['amount'],
  },
  add_stock: {
    usesProduct: true, usesParty: false, usesMoney: true,
    required: ['product', 'qty'], softRequired: [],
  },
  set_price: {
    usesProduct: true, usesParty: false, usesMoney: true,
    required: ['product', 'unitPrice'], softRequired: [],
  },
  check_stock: { usesProduct: true, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  low_stock: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  list_products: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },

  record_expense: { usesProduct: false, usesParty: false, usesMoney: true, required: ['amount'], softRequired: [] },
  record_income: { usesProduct: false, usesParty: false, usesMoney: true, required: ['amount'], softRequired: [] },
  record_payment_in: { usesProduct: false, usesParty: true, usesMoney: true, required: ['party', 'amount'], softRequired: [] },
  record_payment_out: { usesProduct: false, usesParty: true, usesMoney: true, required: ['party', 'amount'], softRequired: [] },

  check_dues: { usesProduct: false, usesParty: true, usesMoney: false, required: [], softRequired: [] },
  report_summary: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  report_sales: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  report_profit: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },

  undo_last: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  help: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  greeting: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
  unknown: { usesProduct: false, usesParty: false, usesMoney: false, required: [], softRequired: [] },
};

export const INTENT_NAMES = Object.keys(INTENTS);
export const spec = (intent) => INTENTS[intent] ?? INTENTS.unknown;
export const usesProduct = (intent) => spec(intent).usesProduct;
export const usesParty = (intent) => spec(intent).usesParty;

/** Intents that write to the books - used to decide whether to confirm. */
export const WRITE_INTENTS = new Set([
  'record_sale', 'record_purchase', 'add_stock', 'set_price',
  'record_expense', 'record_income', 'record_payment_in', 'record_payment_out', 'undo_last',
]);

export default INTENTS;
