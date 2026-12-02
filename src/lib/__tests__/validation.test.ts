import { describe, expect, it } from "vitest";
import { depositCents, serviceSchema } from "../validation";

const valid = {
  name: "Deep clean",
  durationMin: 180,
  priceCents: 20000,
  depositType: "percent" as const,
  depositValue: 25,
};

describe("serviceSchema", () => {
  it("accepts a valid service", () => {
    expect(serviceSchema.safeParse(valid).success).toBe(true);
  });
  it("rejects off-grid durations", () => {
    expect(serviceSchema.safeParse({ ...valid, durationMin: 50 }).success).toBe(false);
  });
  it("rejects fixed deposit above price", () => {
    expect(serviceSchema.safeParse({ ...valid, depositType: "fixed", depositValue: 30000 }).success).toBe(false);
  });
});

describe("depositCents", () => {
  it("computes percent, fixed and none", () => {
    expect(depositCents(valid)).toBe(5000);
    expect(depositCents({ ...valid, depositType: "fixed", depositValue: 3000 })).toBe(3000);
    expect(depositCents({ ...valid, depositType: "none" })).toBe(0);
  });
});
