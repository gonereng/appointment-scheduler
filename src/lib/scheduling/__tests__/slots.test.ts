import { describe, expect, it } from "vitest";
import { generateSlots, localMinutesToUtcMs, windowsForDate } from "../slots";
import type { SlotQuery } from "../types";

const TZ = "America/New_York";
const ms = (iso: string) => Date.parse(iso);

const base: SlotQuery = {
  timezone: TZ,
  fromDate: "2027-01-04", // Monday
  toDate: "2027-01-04",
  service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 0 },
  rules: [{ weekday: 1, startMin: 9 * 60, endMin: 12 * 60 }],
  busy: [],
  nowMs: ms("2027-01-01T00:00:00Z"),
  stepMin: 60,
};

describe("generateSlots", () => {
  it("produces hourly slots inside the working window", () => {
    const slots = generateSlots(base);
    // 09:00, 10:00, 11:00 EST = 14:00, 15:00, 16:00 UTC
    expect(slots.map((s) => s.start)).toEqual([
      "2027-01-04T14:00:00.000Z",
      "2027-01-04T15:00:00.000Z",
      "2027-01-04T16:00:00.000Z",
    ]);
  });

  it("returns nothing on days without rules", () => {
    expect(generateSlots({ ...base, fromDate: "2027-01-05", toDate: "2027-01-05" })).toEqual([]);
  });

  it("removes slots overlapping busy time", () => {
    const slots = generateSlots({
      ...base,
      busy: [{ startMs: ms("2027-01-04T15:30:00Z"), endMs: ms("2027-01-04T15:45:00Z") }],
    });
    expect(slots.map((s) => s.start)).toEqual([
      "2027-01-04T14:00:00.000Z",
      "2027-01-04T16:00:00.000Z",
    ]);
  });

  it("treats back-to-back busy intervals as non-overlapping", () => {
    const slots = generateSlots({
      ...base,
      busy: [{ startMs: ms("2027-01-04T13:00:00Z"), endMs: ms("2027-01-04T14:00:00Z") }],
    });
    expect(slots[0].start).toBe("2027-01-04T14:00:00.000Z");
  });

  it("applies buffers to the blocked interval", () => {
    const slots = generateSlots({
      ...base,
      service: { durationMin: 60, bufferBeforeMin: 0, bufferAfterMin: 30 },
      // existing booking at 10:15 local -> 10:00 slot + 30 min buffer collides
      busy: [{ startMs: ms("2027-01-04T15:15:00Z"), endMs: ms("2027-01-04T15:30:00Z") }],
    });
    expect(slots.map((s) => s.start)).toEqual(["2027-01-04T16:00:00.000Z"]);
  });

  it("respects minimum notice", () => {
    const slots = generateSlots({
      ...base,
      nowMs: ms("2027-01-04T13:30:00Z"),
      minNoticeMin: 60,
    });
    expect(slots.map((s) => s.start)).toEqual([
      "2027-01-04T15:00:00.000Z",
      "2027-01-04T16:00:00.000Z",
    ]);
  });

  it("respects max advance days", () => {
    const slots = generateSlots({ ...base, maxAdvanceDays: 1 });
    expect(slots).toEqual([]);
  });

  it("closed exception removes the day", () => {
    expect(generateSlots({ ...base, exceptions: [{ date: "2027-01-04", closed: true }] })).toEqual([]);
  });

  it("window exception replaces weekly rules", () => {
    const slots = generateSlots({
      ...base,
      exceptions: [{ date: "2027-01-04", windows: [{ startMin: 13 * 60, endMin: 14 * 60 }] }],
    });
    expect(slots.map((s) => s.start)).toEqual(["2027-01-04T18:00:00.000Z"]);
  });

  it("does not offer a slot that would run past closing", () => {
    const slots = generateSlots({ ...base, service: { durationMin: 120, bufferBeforeMin: 0, bufferAfterMin: 0 } });
    expect(slots.map((s) => s.start)).toEqual([
      "2027-01-04T14:00:00.000Z",
      "2027-01-04T15:00:00.000Z",
    ]);
  });
});

describe("DST handling", () => {
  it("keeps 9:00 local on spring-forward day (2027-03-14, US)", () => {
    // Before: EST (UTC-5). After: EDT (UTC-4).
    expect(new Date(localMinutesToUtcMs("2027-03-13", 540, TZ)).toISOString()).toBe("2027-03-13T14:00:00.000Z");
    expect(new Date(localMinutesToUtcMs("2027-03-14", 540, TZ)).toISOString()).toBe("2027-03-14T13:00:00.000Z");
  });

  it("keeps 9:00 local on fall-back day (2027-11-07, US)", () => {
    expect(new Date(localMinutesToUtcMs("2027-11-07", 540, TZ)).toISOString()).toBe("2027-11-07T14:00:00.000Z");
  });

  it("window spanning the spring-forward gap is one hour shorter in real time", () => {
    const [w] = windowsForDate("2027-03-14", TZ, [{ weekday: 7, startMin: 0, endMin: 6 * 60 }]);
    expect((w.endMs - w.startMs) / 3_600_000).toBe(5);
  });

  it("supports a window ending at 24:00", () => {
    const [w] = windowsForDate("2027-01-04", TZ, [{ weekday: 1, startMin: 20 * 60, endMin: 24 * 60 }]);
    expect(new Date(w.endMs).toISOString()).toBe("2027-01-05T05:00:00.000Z");
  });
});
