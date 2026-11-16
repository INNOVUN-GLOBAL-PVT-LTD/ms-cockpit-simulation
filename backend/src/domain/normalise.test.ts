import { describe, expect, it } from 'vitest';
import { looksLikeGarbledPoNumber, mapUom, normaliseCurrency, parseUomMap } from './normalise.js';

describe('the currency a customer wrote', () => {
  it('turns the words and symbols customers print into the ISO code', () => {
    for (const [raw, code] of [['Rupee', 'INR'], ['Rupees', 'INR'], ['Rs.', 'INR'], ['₹', 'INR'], ['US Dollar', 'USD'], ['Euro', 'EUR'], ['£', 'GBP'], [' rupee ', 'INR']] as const) {
      expect(normaliseCurrency(raw)).toBe(code);
    }
  });

  it('upper-cases a code that is already three letters, and knows nothing about what it does not know', () => {
    expect(normaliseCurrency('inr')).toBe('INR');
    expect(normaliseCurrency('USD')).toBe('USD');
    expect(normaliseCurrency('$')).toBeNull(); // several currencies share it, so it is not guessed
    expect(normaliseCurrency('Dollars of the realm')).toBeNull();
    expect(normaliseCurrency('')).toBeNull();
    expect(normaliseCurrency(null)).toBeNull();
  });
});

describe('the unit SAP is sent', () => {
  it('reads "NOS=ST,NUM=ST" and ignores what is not NAME=VALUE', () => {
    expect(parseUomMap('NOS=ST, num = ST ,junk,=x,y=')).toEqual({ NOS: 'ST', NUM: 'ST' });
    expect(parseUomMap('')).toEqual({});
    expect(parseUomMap(undefined)).toEqual({});
  });

  it('maps a listed unit, ignoring case and a trailing dot, and sends any other as written', () => {
    const map = parseUomMap('NOS=ST,NUM=ST');
    expect(mapUom('NOS', map)).toBe('ST');
    expect(mapUom('NOS.', map)).toBe('ST');
    expect(mapUom('nos', map)).toBe('ST');
    expect(mapUom('LM', map)).toBe('LM');
    expect(mapUom(null, map)).toBeNull();
  });
});

describe('a PO number that has been read together with something else', () => {
  it('is suspected when it has a space in it or is very long', () => {
    expect(looksLikeGarbledPoNumber('PO26-27-040G TY')).toBe(true);
    expect(looksLikeGarbledPoNumber('x'.repeat(31))).toBe(true);
  });

  it('is not suspected for the shapes real POs have', () => {
    for (const n of ['5500001966', 'POS2627/800', 'EPI261310', 'PO26-27/340', 'APX-118276', 'LEM-26-04417', '', null]) {
      expect(looksLikeGarbledPoNumber(n)).toBe(false);
    }
  });
});
