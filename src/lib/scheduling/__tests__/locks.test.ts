import { describe, expect, it } from "vitest";
import { lockIdsFor } from "../locks";

const staff = "6650f1a2b3c4d5e6f7a8"; // 20-char Appwrite-style ID
const at = (iso: string) => Date.parse(iso);

describe("lockIdsFor", () => {
  it("creates one lock per 15-minute block", () => {
    const ids = lockIdsFor(staff, { startMs: at("2027-01-04T14:00:00Z"), endMs: at("2027-01-04T15:00:00Z") });
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    ids.forEach((id) => expect(id.length).toBeLessThanOrEqual(36));
  });

  it("overlapping bookings share a lock id; adjacent ones do not", () => {
    const a = lockIdsFor(staff, { startMs: at("2027-01-04T14:00:00Z"), endMs: at("2027-01-04T15:00:00Z") });
    const overlapping = lockIdsFor(staff, { startMs: at("2027-01-04T14:45:00Z"), endMs: at("2027-01-04T15:30:00Z") });
    const adjacent = lockIdsFor(staff, { startMs: at("2027-01-04T15:00:00Z"), endMs: at("2027-01-04T16:00:00Z") });
    expect(a.some((id) => overlapping.includes(id))).toBe(true);
    expect(a.some((id) => adjacent.includes(id))).toBe(false);
  });

  it("rejects off-grid intervals", () => {
    expect(() => lockIdsFor(staff, { startMs: at("2027-01-04T14:05:00Z"), endMs: at("2027-01-04T15:00:00Z") })).toThrow();
  });
});
