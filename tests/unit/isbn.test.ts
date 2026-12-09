import { describe, expect, it } from "vitest";

import {
  isFrenchLanguageGroupIsbn,
  isIsbnBarcode,
  isValidIsbn,
  isbn13ToIsbn10,
  normalizeIsbn,
  pickIsbnBarcode,
  pickPreferredIsbn,
} from "@/domain/isbn";

describe("normalizeIsbn", () => {
  it("strips hyphens and spaces", () => {
    expect(normalizeIsbn("978-0-306-40615-7")).toBe("9780306406157");
    expect(normalizeIsbn("0 306 40615 2")).toBe("9780306406157");
  });

  it("converts a valid ISBN-10 to ISBN-13", () => {
    expect(normalizeIsbn("0306406152")).toBe("9780306406157");
  });

  it("returns ISBN-13 unchanged when already normalized", () => {
    expect(normalizeIsbn("9782070368228")).toBe("9782070368228");
  });

  it("accepts ISBN-10 with X check digit", () => {
    expect(normalizeIsbn("043942089X")).toBe("9780439420891");
  });

  it("converts valid 978 ISBN-13 back to ISBN-10", () => {
    expect(isbn13ToIsbn10("9782070368228")).toBe("207036822X");
    expect(isbn13ToIsbn10("9780306406157")).toBe("0306406152");
  });

  it("returns null for non-978 ISBN-13", () => {
    expect(isbn13ToIsbn10("9791234567890")).toBeNull();
  });

  it("throws on invalid checksum", () => {
    expect(() => normalizeIsbn("9782070368229")).toThrow(/checksum/i);
    expect(() => normalizeIsbn("0306406153")).toThrow(/checksum/i);
  });

  it("throws on wrong length or non-ISBN characters", () => {
    expect(() => normalizeIsbn("123")).toThrow();
    expect(() => normalizeIsbn("abcdefghij")).toThrow();
    expect(() => normalizeIsbn("")).toThrow();
  });
});

describe("isValidIsbn", () => {
  it("accepts ISBN-10 and ISBN-13 with valid checksum", () => {
    expect(isValidIsbn("9782070368228")).toBe(true);
    expect(isValidIsbn("0306406152")).toBe(true);
    expect(isValidIsbn("978-0-306-40615-7")).toBe(true);
  });

  it("rejects invalid checksum and garbage", () => {
    expect(isValidIsbn("9782070368229")).toBe(false);
    expect(isValidIsbn("not-an-isbn")).toBe(false);
    expect(isValidIsbn("")).toBe(false);
  });
});

describe("typed ISBN normalisation", () => {
  it("strips an ISBN / ISBN-13 / ISBN-10 label before validation", () => {
    expect(normalizeIsbn("ISBN 978-2-07-061275-8")).toBe("9782070612758");
    expect(normalizeIsbn("ISBN-13: 978-2-07-061275-8")).toBe("9782070612758");
    expect(normalizeIsbn("isbn13:9782070612758")).toBe("9782070612758");
    expect(normalizeIsbn("ISBN 13 : 9782070612758")).toBe("9782070612758");
    expect(normalizeIsbn("ISBN–13 9782070612758")).toBe("9782070612758");
    expect(normalizeIsbn("ISBN-10: 2-07-036822-X")).toBe("9782070368228");
    expect(normalizeIsbn("ISBN: 207036822x")).toBe("9782070368228");
  });

  it("does not mistake an ISBN-10 starting with 10 or 13 for a label", () => {
    expect(normalizeIsbn("ISBN 1300000007")).toBe("9781300000006");
    expect(normalizeIsbn("ISBN 1000000001")).toBe("9781000000009");
  });

  it("strips en/em dashes, dots, NBSP and other whitespace", () => {
    expect(normalizeIsbn("978–2–07–061275–8")).toBe("9782070612758");
    expect(normalizeIsbn("978—2—07—061275—8")).toBe("9782070612758");
    expect(normalizeIsbn("978.2.07.061275.8")).toBe("9782070612758");
    expect(normalizeIsbn("978 2 07 061275 8")).toBe("9782070612758");
    expect(normalizeIsbn("978 2 07 061275 8")).toBe("9782070612758");
    expect(normalizeIsbn("\t978 2070​612758\n")).toBe("9782070612758");
  });

  it("keeps rejecting labels without a number and non-ISBN text", () => {
    expect(isValidIsbn("ISBN")).toBe(false);
    expect(isValidIsbn("ISBN-13:")).toBe(false);
    expect(isValidIsbn("ISBN abcdefghij")).toBe(false);
    expect(isValidIsbn("Le Petit Prince")).toBe(false);
  });
});

describe("isIsbnBarcode", () => {
  it("accepts EAN-13 barcodes in the 978/979 Bookland range", () => {
    expect(isIsbnBarcode("9782070612758")).toBe(true);
    expect(isIsbnBarcode("9791032100004")).toBe(true);
  });

  it("rejects other EAN-13 barcodes such as price stickers and groceries", () => {
    expect(isIsbnBarcode("4006381333931")).toBe(false);
    expect(isIsbnBarcode("2000000000008")).toBe(false);
  });

  it("rejects ISBN-10 strings, bad check digits and formatted values", () => {
    expect(isIsbnBarcode("207036822X")).toBe(false);
    expect(isIsbnBarcode("0306406152")).toBe(false);
    expect(isIsbnBarcode("9782070612759")).toBe(false);
    expect(isIsbnBarcode("978-2-07-061275-8")).toBe(false);
  });
});

describe("pickIsbnBarcode", () => {
  it("returns the first Bookland EAN-13 among decoded values", () => {
    expect(pickIsbnBarcode(["4006381333931", "9782070612758"])).toBe("9782070612758");
  });

  it("returns null when no decoded value is a book barcode", () => {
    expect(pickIsbnBarcode([])).toBeNull();
    expect(pickIsbnBarcode(["2000000000008", "0306406152"])).toBeNull();
  });
});

describe("isFrenchLanguageGroupIsbn", () => {
  it("recognises the 978-2 and 979-10 registration groups", () => {
    expect(isFrenchLanguageGroupIsbn("9782070612758")).toBe(true);
    expect(isFrenchLanguageGroupIsbn("9791032100004")).toBe(true);
  });

  it("rejects other groups", () => {
    expect(isFrenchLanguageGroupIsbn("9780306406157")).toBe(false);
    expect(isFrenchLanguageGroupIsbn("9791100000007")).toBe(false);
  });
});

describe("pickPreferredIsbn", () => {
  it("prefers a French-language group ISBN and returns it as ISBN-13", () => {
    expect(pickPreferredIsbn(["0547338023", "9780547338026", "2070116271", "9782070116270"])).toBe(
      "9782070116270",
    );
    expect(pickPreferredIsbn(["9780547338026", "9791032100004"])).toBe("9791032100004");
  });

  it("falls back to the first valid ISBN when none is French", () => {
    expect(pickPreferredIsbn(["invalid", "0306406152", "9791100000007"])).toBe("9780306406157");
  });

  it("skips invalid and non-string entries and returns undefined when nothing is valid", () => {
    expect(pickPreferredIsbn([42, null, "9782070612759", "9782070612758"])).toBe("9782070612758");
    expect(pickPreferredIsbn([])).toBeUndefined();
    expect(pickPreferredIsbn(["nope"])).toBeUndefined();
  });
});
