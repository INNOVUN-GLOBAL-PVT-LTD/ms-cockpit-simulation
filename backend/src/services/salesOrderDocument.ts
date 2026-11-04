import type { POHeader, POLineItem } from '@prisma/client';
import { parseDecimal } from '../domain/validation.js';
import { TextPdf, textWidth } from '../lib/textPdf.js';

/**
 * The Sales Order document: what the order became once SAP created it. It is built on demand
 * from the approved purchase order and the Sales Order number SAP answered with, so it can
 * never disagree with what the cockpit holds, and nothing extra is stored.
 *
 * Only what the cockpit actually knows is printed. There is no seller address, tax figure or
 * company code here because none of them is on the record.
 */
export const SELLER_NAME = 'Millennium Semiconductors';

export interface SalesOrderLine {
  item: string;
  material: string;
  description: string;
  qty: string;
  uom: string;
  price: string;
  value: string;
  plant: string;
  delivery: string;
}

export interface SalesOrderDoc {
  soNumber: string;
  soDate: string;
  poNumber: string;
  poDate: string;
  customerName: string;
  customerCode: string;
  addressLines: string[];
  currency: string;
  paymentTerms: string;
  incoterms: string;
  lines: SalesOrderLine[];
  total: string;
  /** Printed under the order when the prices are not the PO's own; empty when they are. */
  priceNote: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateOf = (d: Date) => `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;

/** A figure as 1,234.56 when it reads as a number, otherwise exactly as it was read. */
export function money(raw: string | null | undefined): string {
  const n = parseDecimal(raw);
  if (n == null) return (raw ?? '').trim();
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** The same figure at `factor` of its size, to the cent; as it was read when it is not a number. */
function scaled(raw: string | null | undefined, factor: number): string {
  const n = parseDecimal(raw);
  if (n == null || factor === 1) return money(raw);
  return (Math.round(n * factor * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (line && (line + ' ' + word).length > max) {
        out.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

/**
 * SAP's answer carries only the order number, so the cockpit has no SAP prices to print and
 * uses the PO's. `priceFactor` is a demo setting for showing SAP pricing the order differently:
 * 0.6 prints every price and value at 60% of the PO's (40% lower), and the document says so.
 * Quantities are never changed.
 */
export function salesOrderFromRecord(
  record: {
    soNumber: string | null;
    statusChangedAt: Date;
    header: (POHeader & { lineItems: POLineItem[] }) | null;
  },
  { priceFactor = 1 }: { priceFactor?: number } = {},
): SalesOrderDoc {
  const h = record.header;
  const lines: SalesOrderLine[] = [...(h?.lineItems ?? [])]
    .sort((a, b) => a.lineNumber - b.lineNumber)
    .map((l) => ({
      // SAP numbers sales order items in tens.
      item: String(l.lineNumber * 10),
      material: l.materialCode ?? l.customerMaterialNumber ?? '',
      description: l.description ?? '',
      qty: (l.quantity ?? '').trim(),
      uom: l.uom ?? '',
      price: scaled(l.unitPrice, priceFactor),
      value: scaled(l.lineNetValue, priceFactor),
      plant: l.plant ?? '',
      delivery: l.deliveryDate ?? '',
    }));

  // The total is the sum of the lines when every line reads as a number; otherwise the PO's own total.
  const values = (h?.lineItems ?? []).map((l) => parseDecimal(l.lineNetValue));
  const total = values.length > 0 && values.every((v) => v != null)
    ? scaled(String(values.reduce((a, b) => a! + b!, 0)), priceFactor)
    : scaled(h?.poTotalValue, priceFactor);

  return {
    soNumber: record.soNumber ?? '',
    soDate: dateOf(record.statusChangedAt),
    poNumber: h?.poNumber ?? '',
    poDate: h?.poDate ?? '',
    customerName: h?.customerName ?? '',
    customerCode: h?.customerCode ?? '',
    addressLines: wrap(h?.shipTo ?? h?.billTo ?? '', 88),
    currency: h?.currency ?? '',
    paymentTerms: h?.paymentTerms ?? '',
    incoterms: h?.incoterms ?? '',
    lines,
    total,
    priceNote:
      priceFactor === 1
        ? ''
        : `Demo pricing: net prices and values are ${Math.round(priceFactor * 1000) / 10}% of those on the customer's purchase order.`,
  };
}

/** `qty`, `price` and `value` are the right-hand edges of their columns; the rest are left edges. */
const COLS = { item: 56, material: 82, description: 150, qty: 276, uom: 284, price: 366, value: 430, plant: 442, delivery: 480 };

/** Cut a cell to its column rather than let it run into the next one. */
const clip = (s: string, size: number, width: number) => {
  let out = s;
  while (out.length > 1 && textWidth(out, size) > width) out = out.slice(0, -1);
  return out;
};

export function buildSalesOrderPdf(so: SalesOrderDoc): Buffer {
  const pdf = new TextPdf();

  pdf.text(SELLER_NAME, 56, 66, { size: 16, bold: true });
  pdf.text('SALES ORDER CONFIRMATION', 56, 100, { size: 14, bold: true });
  pdf.rule(110, { width: 1 });

  const left: [string, string][] = [
    ['Sales Order No.', so.soNumber],
    ['Sales Order Date', so.soDate],
    ['Customer PO No.', so.poNumber],
    ['Customer PO Date', so.poDate],
  ];
  const right: [string, string][] = (
    [
      ['Account No.', so.customerCode],
      ['Currency', so.currency],
      ['Payment Terms', so.paymentTerms],
      ['Incoterms', so.incoterms],
    ] as [string, string][]
  ).filter(([, v]) => v.trim() !== '');
  left.forEach(([k, v], i) => {
    pdf.text(k, 56, 132 + i * 15, { bold: true });
    pdf.text(v, 160, 132 + i * 15);
  });
  right.forEach(([k, v], i) => {
    pdf.text(k, 320, 132 + i * 15, { bold: true });
    pdf.text(v, 410, 132 + i * 15);
  });

  pdf.text('Sold-to / Ship-to', 56, 208, { bold: true });
  pdf.text(so.customerName, 56, 222);
  so.addressLines.slice(0, 4).forEach((l, i) => pdf.text(l, 56, 236 + i * 14));

  const heading = (top: number) => {
    const h = { size: 9, bold: true } as const;
    pdf.text('Item', COLS.item, top, h);
    pdf.text('Material', COLS.material, top, h);
    pdf.text('Description', COLS.description, top, h);
    pdf.text('Qty', COLS.qty, top, { ...h, align: 'right' });
    pdf.text('UOM', COLS.uom, top, h);
    pdf.text('Net price', COLS.price, top, { ...h, align: 'right' });
    pdf.text('Net value', COLS.value, top, { ...h, align: 'right' });
    pdf.text('Plant', COLS.plant, top, h);
    pdf.text('Delivery', COLS.delivery, top, h);
    pdf.rule(top + 6);
  };

  let top = 304;
  heading(top);
  top += 22;
  for (const l of so.lines) {
    if (top > 770) {
      pdf.newPage();
      top = 60;
      heading(top);
      top += 22;
    }
    const s = { size: 9 } as const;
    pdf.text(l.item, COLS.item, top, s);
    pdf.text(clip(l.material, 9, COLS.description - COLS.material - 6), COLS.material, top, s);
    pdf.text(clip(l.description, 9, COLS.qty - COLS.description - 34), COLS.description, top, s);
    pdf.text(l.qty, COLS.qty, top, { ...s, align: 'right' });
    pdf.text(l.uom, COLS.uom, top, s);
    pdf.text(l.price, COLS.price, top, { ...s, align: 'right' });
    pdf.text(l.value, COLS.value, top, { ...s, align: 'right' });
    pdf.text(l.plant, COLS.plant, top, s);
    pdf.text(l.delivery, COLS.delivery, top, s);
    top += 16;
  }

  if (top > 730) {
    pdf.newPage();
    top = 60;
  }
  pdf.rule(top - 4);
  pdf.text('Total', COLS.price - 40, top + 14, { bold: true });
  pdf.text(`${so.currency} ${so.total}`.trim(), COLS.value, top + 14, { bold: true, align: 'right' });

  pdf.text(`Please quote Sales Order ${so.soNumber} on all correspondence and delivery queries.`, 56, top + 52, { size: 8 });
  pdf.text('Prepared from the approved purchase order. The Sales Order number was issued by SAP.', 56, top + 64, { size: 8 });
  if (so.priceNote) pdf.text(so.priceNote, 56, top + 76, { size: 8 });
  return pdf.build();
}
