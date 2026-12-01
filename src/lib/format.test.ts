import { describe, expect, it } from "vitest";
import { formatAmount, formatExchangeRate, formatPercent, formatQuantity } from "./format";

describe("shared numeric formatters", () => {
  it("formats monetary amounts with exactly two decimals", () => {
    expect(formatAmount(1234)).toBe("1\u202f234,00");
    expect(formatAmount("12,5")).toBe("12,50");
    expect(formatAmount(0)).toBe("0,00");
  });
  it("formats percentages with exactly two decimals", () => {
    expect(formatPercent(1)).toBe("1,00 %");
    expect(formatPercent("-0,125")).toBe("-0,13 %");
  });
  it("keeps quantity precision without forcing trailing zeros", () => {
    expect(formatQuantity(1.23456789)).toBe("1,234568");
    expect(formatQuantity(2)).toBe("2");
  });
  it("keeps exchange-rate precision separate from monetary amounts", () => {
    expect(formatExchangeRate(1.23456)).toBe("1,23456");
    expect(formatExchangeRate(null)).toBe("Non disponible");
  });
  it("never fabricates a numeric value for missing or invalid data", () => {
    expect(formatAmount(null)).toBe("Non disponible");
    expect(formatAmount("n.c.")).toBe("Non disponible");
  });
});
