import { describe, expect, it } from "vitest";

import { formattingLocale, regionOf, regionalDefaults } from "@/lib/regional";

describe("regionalDefaults", () => {
  it("uses the time zone's country first", () => {
    expect(regionalDefaults(["en"], "America/Toronto")).toEqual({ country: "CA", currency: "CAD", weekStartsOn: 0 });
    expect(regionalDefaults(["en-US"], "Europe/London")).toEqual({ country: "GB", currency: "GBP", weekStartsOn: 1 });
    expect(regionalDefaults(["ja"], "Asia/Tokyo")).toEqual({ country: "JP", currency: "JPY", weekStartsOn: 0 });
  });

  it("falls back to the language tag's region", () => {
    expect(regionalDefaults(["pt-BR", "en"], "America/Recife")).toEqual({ country: "BR", currency: "BRL", weekStartsOn: 0 });
    expect(regionalDefaults(["de-DE"], null)).toEqual({ country: "DE", currency: "EUR", weekStartsOn: 1 });
  });

  it("defaults to US dollars and Monday when nothing names a country", () => {
    expect(regionalDefaults(["en"], "UTC")).toEqual({ country: null, currency: "USD", weekStartsOn: 1 });
    expect(regionalDefaults([], null).country).toBeNull();
  });

  it("keeps a recognised country with an unmapped currency on USD", () => {
    expect(regionalDefaults(["is-IS"], null)).toEqual({ country: "IS", currency: "USD", weekStartsOn: 1 });
  });
});

describe("regionOf", () => {
  it("reads the region subtag and ignores malformed tags", () => {
    expect(regionOf("en-GB")).toBe("GB");
    expect(regionOf("zh-Hant-TW")).toBe("TW");
    expect(regionOf("es-419")).toBeNull();
    expect(regionOf("en")).toBeNull();
    expect(regionOf("not a tag!!")).toBeNull();
  });
});

describe("formattingLocale", () => {
  it("uses the device's locale when it matches the UI language", () => {
    expect(formattingLocale("en", "en-GB", "en-US")).toBe("en-GB");
    expect(formattingLocale("fr", "fr-FR", "fr-CA")).toBe("fr-FR");
  });

  it("falls back for another language, a missing tag, or garbage", () => {
    expect(formattingLocale("en", "fr-FR", "en-US")).toBe("en-US");
    expect(formattingLocale("en", undefined, "en-US")).toBe("en-US");
    expect(formattingLocale("en", "<script>", "en-US")).toBe("en-US");
  });
});
