import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, SHIFT_LABELS, type ShiftData, useData } from "./personalOs";
import { type ShiftKind, toMinute, toTime, WEEK_DAYS, weekEntries } from "./shiftWeek";
import { Card } from "./TodaySection";

const KINDS: ReadonlyArray<ShiftKind> = ["day", "evening", "night", "off"];
const DEFAULT_HOURS = {
  day: ["08:00", "16:00"],
  evening: ["16:00", "00:00"],
  night: ["00:00", "08:00"],
  off: ["", ""],
} as const;

function Choice(props: {
  readonly label: string;
  readonly on: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Button
      size="compact"
      tone={props.on ? "primary" : "secondary"}
      label={props.label}
      onPress={props.onPress}
    />
  );
}

export function ShiftSection({ call }: { readonly call: Call }) {
  const shift = useData<ShiftData>(call, "shift");
  const [weeksAhead, setWeeksAhead] = useState(0);
  const [kind, setKind] = useState<ShiftKind>("day");
  const [hours, setHours] = useState<readonly [string, string]>(DEFAULT_HOURS.day);
  const [days, setDays] = useState([true, true, true, true, true, false, false]);
  const [message, setMessage] = useState("");

  const apply = async () => {
    if (!shift.data) return;
    const [start, end] = [toMinute(hours[0]), toMinute(hours[1])];
    if (kind !== "off" && (start === null || end === null)) {
      setMessage("Saatleri 08:00 gibi yaz.");
      return;
    }
    const saved = await call("shift/exception", {
      entries: weekEntries({
        today: shift.data.today,
        weeksAhead,
        days,
        kind,
        startMinute: start,
        endMinute: end,
      }),
    });
    setMessage(saved ? "Kaydedildi." : "Kaydedilemedi.");
    await shift.reload();
  };

  return (
    <>
      <Card title="Haftayı tek seferde gir">
        <View className="flex-row flex-wrap gap-2">
          {["Bu hafta", "Gelecek hafta"].map((label, index) => (
            <Choice
              key={label}
              label={label}
              on={weeksAhead === index}
              onPress={() => setWeeksAhead(index)}
            />
          ))}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {KINDS.map((option) => (
            <Choice
              key={option}
              label={SHIFT_LABELS[option]}
              on={kind === option}
              onPress={() => {
                setKind(option);
                setHours(DEFAULT_HOURS[option]);
              }}
            />
          ))}
        </View>
        {kind === "off" ? null : (
          <View className="flex-row gap-2">
            <TextInput
              accessibilityLabel="Başlangıç saati"
              className="flex-1"
              value={hours[0]}
              onChangeText={(start) => setHours([start, hours[1]])}
            />
            <TextInput
              accessibilityLabel="Bitiş saati"
              className="flex-1"
              value={hours[1]}
              onChangeText={(end) => setHours([hours[0], end])}
            />
          </View>
        )}
        <View className="flex-row flex-wrap gap-2">
          {WEEK_DAYS.map((label, index) => (
            <Choice
              key={label}
              label={label}
              on={days[index] === true}
              onPress={() => setDays(days.map((on, at) => (at === index ? !on : on)))}
            />
          ))}
        </View>
        <Button tone="primary" label="Seçili günlere uygula" onPress={() => void apply()} />
        {message ? <Text className="text-sm text-foreground-muted">{message}</Text> : null}
      </Card>

      <Card title="Önümüzdeki günler">
        {shift.data?.schedule.map((entry) => (
          <View key={entry.date} className="flex-row justify-between">
            <Text className="text-sm">
              {new Date(`${entry.date}T12:00:00`).toLocaleDateString("tr-TR", {
                weekday: "short",
                day: "numeric",
                month: "short",
              })}
            </Text>
            <Text className="text-sm text-foreground-muted">
              {entry.source === "default_off" ? "girilmedi" : SHIFT_LABELS[entry.shiftKind]}
              {entry.startMinute !== null && entry.endMinute !== null
                ? ` ${toTime(entry.startMinute)}–${toTime(entry.endMinute)}`
                : ""}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}
