import { describe, expect, it } from 'vitest';
import { buildSalesOrderPdf, money, salesOrderFromRecord, type SalesOrderDoc } from './salesOrderDocument.js';

const line = (n: number, over: Record<string, unknown> = {}) => ({
  id: `l${n}`, headerId: 'h1', lineNumber: n, materialCode: 'FG111_A', customerMaterialNumber: null,
  description: null, quantity: '100', uom: 'LM', unitPrice: '50,000.00', lineNetValue: '50,000.00',
  deliveryDate: '30.09.2026', plant: '1710', ...over,
});
const header = (lines = [line(1)], over: Record<string, unknown> = {}) => ({
  id: 'h1', recordId: 'r1', poNumber: '6100000029', poDate: '25.09.2026', customerName: 'Shree Demo Industries Pvt Ltd',
  customerCode: '42343', shipTo: 'Plot 14, MIDC Industrial Area, Pune 411019, India', billTo: null,
  requestedDeliveryDate: '30.09.2026', currency: 'INR', paymentTerms: null, incoterms: null, poTotalValue: '50,000.00',
  contact: null, updatedAt: new Date(), lineItems: lines, ...over,
});
const record = (h = header()) => ({ soNumber: '0010002531', statusChangedAt: new Date('2026-11-03T15:43:03Z'), header: h });

/** The PDF's text is uncompressed, so what it says can be read straight out of the bytes. */
const textOf = (pdf: Buffer) => pdf.toString('latin1');

describe('the Sales Order document, from a record', () => {
  it('carries SAP\'s number, the PO it came from and the customer', () => {
    const so = salesOrderFromRecord(record());
    expect(so).toMatchObject({
      soNumber: '0010002531', soDate: '03.11.2026', poNumber: '6100000029', poDate: '25.09.2026',
      customerName: 'Shree Demo Industries Pvt Ltd', customerCode: '42343', currency: 'INR',
    });
    expect(so.addressLines).toEqual(['Plot 14, MIDC Industrial Area, Pune 411019, India']);
  });

  it('numbers the items in tens, as SAP does, in line order', () => {
    const so = salesOrderFromRecord(record(header([line(2, { materialCode: 'B' }), line(1, { materialCode: 'A' })])));
    expect(so.lines.map((l) => [l.item, l.material])).toEqual([['10', 'A'], ['20', 'B']]);
  });

  it('totals the lines when every one reads as a number, and falls back to the PO total when one does not', () => {
    const two = header([line(1, { lineNetValue: '1.234,50' }), line(2, { lineNetValue: '765,50' })]);
    expect(salesOrderFromRecord(record(two)).total).toBe('2,000.00');
    const bad = header([line(1), line(2, { lineNetValue: 'n/a' })], { poTotalValue: '9,999.00' });
    expect(salesOrderFromRecord(record(bad)).total).toBe('9,999.00');
  });

  it('writes a figure as 1,234.56 and leaves one it cannot read exactly as it was', () => {
    expect(money('50000')).toBe('50,000.00');
    expect(money('1.234,56')).toBe('1,234.56');
    expect(money('on request')).toBe('on request');
    expect(money(null)).toBe('');
  });

  it('falls back to the bill-to address when there is no ship-to', () => {
    const h = header([line(1)], { shipTo: null, billTo: 'Accounts, Pune' });
    expect(salesOrderFromRecord(record(h)).addressLines).toEqual(['Accounts, Pune']);
  });
});

describe('the demo price factor', () => {
  const lower = (f: number, h = header()) => salesOrderFromRecord(record(h), { priceFactor: f });

  it('prints the PO\'s own prices when the factor is 1, and says nothing about it', () => {
    const so = lower(1);
    expect([so.lines[0]!.price, so.lines[0]!.value, so.total]).toEqual(['50,000.00', '50,000.00', '50,000.00']);
    expect(so.priceNote).toBe('');
  });

  it('prints every price, value and the total 40% lower at 0.6, and leaves the quantity alone', () => {
    const so = lower(0.6, header([line(1), line(2, { quantity: '40', unitPrice: '500', lineNetValue: '20,000.00' })]));
    expect(so.lines.map((l) => [l.qty, l.price, l.value])).toEqual([
      ['100', '30,000.00', '30,000.00'],
      ['40', '300.00', '12,000.00'],
    ]);
    expect(so.total).toBe('42,000.00');
  });

  it('rounds to the cent', () => {
    expect(lower(0.6, header([line(1, { unitPrice: '10.05', lineNetValue: '10.05' })])).lines[0]!.price).toBe('6.03');
  });

  it('scales the PO total when the lines cannot be added, and leaves a figure it cannot read as it was', () => {
    const bad = header([line(1, { lineNetValue: 'n/a', unitPrice: 'on request' })], { poTotalValue: '1,000.00' });
    const so = lower(0.6, bad);
    expect(so.total).toBe('600.00');
    expect(so.lines[0]!.price).toBe('on request');
  });

  it('says on the document that the prices are not the PO\'s', () => {
    const so = lower(0.6);
    expect(so.priceNote).toBe("Demo pricing: net prices and values are 60% of those on the customer's purchase order.");
    const t = textOf(buildSalesOrderPdf(so));
    expect(t).toContain('Demo pricing');
    expect(t).toContain('INR 30,000.00');
  });
});

describe('the Sales Order PDF', () => {
  const doc = (over: Partial<SalesOrderDoc> = {}): SalesOrderDoc => ({ ...salesOrderFromRecord(record()), ...over });

  it('is a PDF that says what the order is', () => {
    const pdf = buildSalesOrderPdf(doc());
    const t = textOf(pdf);
    expect(t.startsWith('%PDF-1.4')).toBe(true);
    expect(t.trimEnd().endsWith('%%EOF')).toBe(true);
    for (const s of ['SALES ORDER CONFIRMATION', '0010002531', '6100000029', 'Shree Demo Industries Pvt Ltd', 'FG111_A', 'INR 50,000.00']) {
      expect(t).toContain(s);
    }
  });

  it('does not invent what it does not know', () => {
    const t = textOf(buildSalesOrderPdf(doc()));
    expect(t).not.toContain('Payment Terms');
    expect(t).not.toContain('Incoterms');
    expect(t).not.toContain('Tax');
  });

  it('prints the terms when the PO has them', () => {
    const t = textOf(buildSalesOrderPdf(doc({ paymentTerms: 'Net 30', incoterms: 'DAP Pune' })));
    expect(t).toContain('Net 30');
    expect(t).toContain('DAP Pune');
  });

  it('runs onto a second page when there are many lines, and repeats the column headings there', () => {
    const many = Array.from({ length: 60 }, (_, i) => line(i + 1));
    const t = textOf(buildSalesOrderPdf(doc(salesOrderFromRecord(record(header(many))))));
    expect(t.match(/\/Type \/Page /g)?.length).toBeGreaterThan(1);
    expect(t.match(/\(Net price\) Tj/g)?.length).toBe(t.match(/\/Type \/Page /g)?.length);
  });

  it('keeps the file sound when a name has accents or characters outside Latin-1', () => {
    const pdf = buildSalesOrderPdf(doc({ customerName: 'Établissements Lemaire 株式会社 (Ltd)' }));
    const t = textOf(pdf);
    expect(t).toContain('\\(Ltd\\)');
    expect(t).toContain('?'); // the characters WinAnsi cannot hold
    // Every stream's declared length matches its bytes, so a viewer does not reject the file.
    for (const m of t.matchAll(/<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/g)) {
      expect(Buffer.byteLength(m[2]!, 'latin1')).toBe(Number(m[1]));
    }
    // And the cross-reference table points at the objects it says it does.
    const startxref = Number(/startxref\n(\d+)/.exec(t)![1]);
    expect(t.slice(startxref, startxref + 4)).toBe('xref');
    const entries = [...t.slice(startxref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    entries.forEach((off, i) => expect(t.slice(off, off + 7)).toBe(`${i + 1} 0 obj`));
  });
});
