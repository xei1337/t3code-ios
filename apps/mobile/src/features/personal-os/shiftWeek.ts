export type ShiftKind = "day" | "evening" | "night" | "off";

export const toMinute = (time: string) => {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export const toTime = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export const WEEK_DAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

/** Entries filling one week from today on; days that are not picked become days off. */
export function weekEntries(input: {
  readonly today: string;
  readonly weeksAhead: number;
  readonly days: ReadonlyArray<boolean>;
  readonly kind: ShiftKind;
  readonly startMinute: number | null;
  readonly endMinute: number | null;
}) {
  const base = new Date(`${input.today}T00:00:00Z`);
  const monday = base.getTime() - ((base.getUTCDay() + 6) % 7) * 86_400_000;
  return WEEK_DAYS.flatMap((_, index) => {
    const date = new Date(monday + (input.weeksAhead * 7 + index) * 86_400_000)
      .toISOString()
      .slice(0, 10);
    if (date < input.today) return [];
    const working = input.days[index] === true && input.kind !== "off";
    return [
      {
        date,
        shiftKind: working ? input.kind : ("off" as const),
        startMinute: working ? input.startMinute : null,
        endMinute: working ? input.endMinute : null,
      },
    ];
  });
}
