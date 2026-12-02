import { describe, expect, it } from "vitest";
import { checkSeriesConflicts, expandSeries } from "../recurrence";

const TZ = "America/New_York";
const svc = { durationMin: 120, bufferBeforeMin: 0, bufferAfterMin: 0 };

describe("expandSeries", () => {
  it("expands every 2 weeks", () => {
    const occ = expandSeries(
      { intervalWeeks: 2, startDate: "2027-01-05", startMin: 9 * 60 },
      svc, TZ, "2027-01-01", "2027-02-28",
    );
    expect(occ.map((o) => o.localDate)).toEqual(["2027-01-05", "2027-01-19", "2027-02-02", "2027-02-16"]);
    expect(occ.map((o) => o.index)).toEqual([0, 1, 2, 3]);
  });

  it("keeps local wall time across DST", () => {
    const occ = expandSeries(
      { intervalWeeks: 1, startDate: "2027-03-09", startMin: 9 * 60 },
      svc, TZ, "2027-03-01", "2027-03-17",
    );
    expect(occ.map((o) => o.start)).toEqual([
      "2027-03-09T14:00:00.000Z", // EST
      "2027-03-16T13:00:00.000Z", // EDT
    ]);
  });

  it("starts mid-series with stable indexes", () => {
    const occ = expandSeries(
      { intervalWeeks: 1, startDate: "2027-01-04", startMin: 600 },
      svc, TZ, "2027-01-20", "2027-02-01",
    );
    expect(occ.map((o) => [o.index, o.localDate])).toEqual([
      [3, "2027-01-25"],
      [4, "2027-02-01"],
    ]);
  });

  it("honours count and untilDate", () => {
    const rule = { intervalWeeks: 1 as const, startDate: "2027-01-04", startMin: 600 };
    expect(expandSeries({ ...rule, count: 3 }, svc, TZ, "2027-01-01", "2027-12-31")).toHaveLength(3);
    expect(expandSeries({ ...rule, untilDate: "2027-01-18" }, svc, TZ, "2027-01-01", "2027-12-31")).toHaveLength(3);
  });

  it("rejects unsupported intervals", () => {
    expect(() =>
      expandSeries({ intervalWeeks: 5 as never, startDate: "2027-01-04", startMin: 0 }, svc, TZ, "2027-01-01", "2027-02-01"),
    ).toThrow();
  });
});

describe("checkSeriesConflicts", () => {
  it("splits free and conflicting occurrences", () => {
    const occ = expandSeries(
      { intervalWeeks: 1, startDate: "2027-01-04", startMin: 9 * 60 },
      svc, TZ, "2027-01-01", "2027-01-18",
    );
    const busy = [{ startMs: Date.parse("2027-01-11T15:00:00Z"), endMs: Date.parse("2027-01-11T16:00:00Z") }];
    const { available, conflicts } = checkSeriesConflicts(occ, busy);
    expect(available.map((o) => o.localDate)).toEqual(["2027-01-04", "2027-01-18"]);
    expect(conflicts.map((o) => o.localDate)).toEqual(["2027-01-11"]);
  });
});
