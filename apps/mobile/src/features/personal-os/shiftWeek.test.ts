import { describe, expect, it } from "vite-plus/test";

import { toMinute, weekEntries } from "./shiftWeek";

describe("weekEntries", () => {
  it("fills from today, turning unpicked days into days off", () => {
    // 2026-12-10 is a Thursday.
    const entries = weekEntries({
      today: "2026-12-10",
      weeksAhead: 0,
      days: [true, true, true, true, true, false, false],
      kind: "night",
      startMinute: toMinute("00:00"),
      endMinute: toMinute("8:00"),
    });
    expect(entries.map((entry) => [entry.date, entry.shiftKind, entry.endMinute])).toEqual([
      ["2026-12-10", "night", 480],
      ["2026-12-11", "night", 480],
      ["2026-12-12", "off", null],
      ["2026-12-13", "off", null],
    ]);
    expect(toMinute("25:00")).toBeNull();
  });
});
