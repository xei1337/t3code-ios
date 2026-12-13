/** Apple Watch numbers, workouts and body measurements, as on the computer's Sağlık page. */
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import type { HealthData, HealthDay } from "./personalOs";
import { Card } from "./TodaySection";

interface Metric {
  readonly label: string;
  readonly unit: string;
  readonly digits?: number;
  readonly pick: (day: HealthDay) => number | null;
}

const METRICS: ReadonlyArray<Metric> = [
  { label: "Adım", unit: "", pick: (d) => d.steps },
  { label: "Aktif enerji", unit: "kcal", pick: (d) => d.activeKcal },
  { label: "Egzersiz", unit: "dk", pick: (d) => d.exerciseMin },
  { label: "Ayakta", unit: "saat", pick: (d) => d.standHours },
  { label: "Mesafe", unit: "km", digits: 2, pick: (d) => d.distanceM && d.distanceM / 1000 },
  { label: "Uyku", unit: "saat", digits: 1, pick: (d) => d.sleepHours },
  { label: "Dinlenme nabzı", unit: "bpm", pick: (d) => d.restingHeartRate },
  { label: "HRV", unit: "ms", pick: (d) => d.hrvMs },
];

const WORKOUT_NAMES: Readonly<Record<string, string>> = {
  walking: "Yürüyüş",
  running: "Koşu",
  cycling: "Bisiklet",
  swimming: "Yüzme",
  traditionalStrengthTraining: "Ağırlık",
  functionalStrengthTraining: "Fonksiyonel kuvvet",
  highIntensityIntervalTraining: "HIIT",
  hiking: "Doğa yürüyüşü",
  yoga: "Yoga",
  other: "Antrenman",
};

const BODY_ROWS = [
  { type: "BodyMass", label: "Kilo", unit: "kg", digits: 1, scale: 1 },
  { type: "Height", label: "Boy", unit: "m", digits: 2, scale: 1 },
  { type: "VO2Max", label: "VO₂ max", unit: "ml/kg·dk", digits: 1, scale: 1 },
  { type: "OxygenSaturation", label: "Kan oksijeni", unit: "%", digits: 0, scale: 100 },
  { type: "RespiratoryRate", label: "Solunum", unit: "/dk", digits: 1, scale: 1 },
  { type: "AppleSleepingWristTemperature", label: "Bilek sıcaklığı", unit: "°C", digits: 1, scale: 1 },
];

const format = (value: number, digits = 0) =>
  value.toLocaleString("tr-TR", { maximumFractionDigits: digits });

function MetricTile({
  metric,
  days,
}: {
  readonly metric: Metric;
  readonly days: ReadonlyArray<HealthDay>;
}) {
  const week = days.slice(-7);
  const values = week.map((day) => metric.pick(day) ?? null);
  const today = values.at(-1) ?? null;
  const before = days
    .slice(-8, -1)
    .map((day) => metric.pick(day))
    .filter((value): value is number => typeof value === "number");
  const max = Math.max(0, ...values.map((value) => value ?? 0));
  const text = (value: number) => `${format(value, metric.digits)} ${metric.unit}`.trim();

  return (
    <View className="w-[48%] gap-1 rounded-2xl bg-card p-3">
      <Text className="text-xs text-foreground-muted">{metric.label}</Text>
      <Text className="text-lg font-semibold">{today === null ? "Yok" : text(today)}</Text>
      <View className="h-8 flex-row items-end gap-1">
        {week.map((day, index) => (
          <View
            key={day.day}
            className="flex-1 rounded-sm bg-primary"
            style={{
              height: `${max === 0 ? 0 : ((values[index] ?? 0) / max) * 100}%`,
              opacity: index === week.length - 1 ? 1 : 0.45,
            }}
          />
        ))}
      </View>
      <Text className="text-xs text-foreground-muted">
        {before.length === 0
          ? "Geçmiş veri yok"
          : `7 gün ort. ${text(before.reduce((sum, value) => sum + value, 0) / before.length)}`}
      </Text>
    </View>
  );
}

export function HealthWatch({ data }: { readonly data: HealthData }) {
  const height = data.body.find((row) => row.type === "Height")?.value;
  const weight = data.body.find((row) => row.type === "BodyMass")?.value;

  return (
    <>
      <Text className="text-xs text-foreground-muted">
        {data.lastSampleAtMs
          ? `Son saat verisi: ${new Date(data.lastSampleAtMs).toLocaleString("tr-TR")}`
          : "Apple Watch verisi henüz gelmedi."}
      </Text>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {METRICS.map((metric) => (
          <MetricTile key={metric.label} metric={metric} days={data.days} />
        ))}
      </View>

      <Card title="Son antrenmanlar">
        {data.workouts.map((workout) => (
          <View key={workout.startMs}>
            <Text className="text-sm">
              {WORKOUT_NAMES[workout.activityType] ?? workout.activityType} ·{" "}
              {new Date(workout.startMs).toLocaleDateString("tr-TR")}
            </Text>
            <Text className="text-xs text-foreground-muted">
              {[
                `${format(workout.durationSeconds / 60)} dk`,
                workout.distanceM ? `${format(workout.distanceM / 1000, 2)} km` : null,
                workout.kcal ? `${format(workout.kcal)} kcal` : null,
                workout.avgHeartRate ? `ort. ${format(workout.avgHeartRate)} bpm` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        ))}
        {data.workouts.length === 0 ? (
          <Text className="text-sm text-foreground-muted">Antrenman kaydı yok.</Text>
        ) : null}
      </Card>

      <Card title="Vücut ölçümleri">
        {BODY_ROWS.map((row) => {
          const sample = data.body.find((entry) => entry.type === row.type);
          return sample ? (
            <Text key={row.type} className="text-sm">
              {row.label}: {format(sample.value * row.scale, row.digits)} {row.unit}
            </Text>
          ) : null;
        })}
        {height && weight ? (
          <Text className="text-sm">
            Vücut kitle indeksi: {format(weight / (height * height), 1)}
          </Text>
        ) : null}
        {data.body.length === 0 ? (
          <Text className="text-sm text-foreground-muted">Ölçüm yok.</Text>
        ) : null}
      </Card>
    </>
  );
}
