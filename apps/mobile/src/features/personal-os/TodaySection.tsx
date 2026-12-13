import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { NativeSwitch } from "../../components/ui/NativeSwitch";
import {
  type Call,
  type HealthData,
  healthOverviewPath,
  type NewsData,
  SHIFT_LABELS,
  type ShiftData,
  useData,
} from "./personalOs";

export function Card(props: { readonly title: string; readonly children: React.ReactNode }) {
  return (
    <View className="gap-2 rounded-2xl bg-card p-4">
      <Text className="text-sm font-semibold">{props.title}</Text>
      {props.children}
    </View>
  );
}

export function TodaySection({ call }: { readonly call: Call }) {
  const shift = useData<ShiftData>(call, "shift").data;
  const health = useData<HealthData>(call, healthOverviewPath()).data;
  const news = useData<NewsData>(call, "news").data;
  const approvals = useData<{ enabled: boolean }>(call, "approvals/notify");
  const briefing = useData<{ hour: number | null }>(call, "briefing");

  const today = shift?.schedule[0];
  const day = health?.days.at(-1);
  const eaten = health?.nutrition.meals.reduce(
    (total, meal) => total + (meal.kcalMin + meal.kcalMax) / 2,
    0,
  );

  return (
    <>
      <Card title="Vardiya">
        {today && today.source !== "default_off" ? (
          <>
            <Text className="text-base">Bugün: {SHIFT_LABELS[today.shiftKind]}</Text>
            {shift?.insights.map((insight) => (
              <Text key={insight.ruleId} className="text-sm text-foreground-muted">
                {insight.recommendation}
              </Text>
            ))}
          </>
        ) : (
          <Text className="text-sm text-foreground-muted">Bu hafta için vardiya girilmedi.</Text>
        )}
      </Card>

      <Card title="Sağlık">
        <Text className="text-base">
          Yenen: {eaten === undefined ? "yok" : `${Math.round(eaten)} kcal`} · Su:{" "}
          {health ? `${health.nutrition.waterMl} ml` : "yok"}
        </Text>
        <Text className="text-sm text-foreground-muted">
          Adım: {day?.steps ?? "yok"} · Uyku: {day?.sleepHours ?? "yok"} saat
        </Text>
      </Card>

      <Card title="Haber">
        {news?.items.slice(0, 3).map((item) => (
          <Text key={item.dedupHash} className="text-sm">
            • {item.title}
          </Text>
        ))}
        {news?.items.length === 0 ? (
          <Text className="text-sm text-foreground-muted">Henüz haber kaynağı yok.</Text>
        ) : null}
      </Card>

      <Card title="Sabah brifingi">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-sm text-foreground-muted">
            Vardiya, ders, haber ve Radar her sabah saat {briefing.data?.hour ?? 7}:00 bildirimi
            olarak gelsin.
          </Text>
          <NativeSwitch
            accessibilityLabel="Sabah brifingini telefona gönder"
            value={(briefing.data?.hour ?? null) !== null}
            disabled={briefing.data === null}
            onValueChange={(enabled: boolean) => {
              void call("briefing", { hour: enabled ? 7 : null }).then(briefing.reload);
            }}
          />
        </View>
      </Card>

      <Card title="Saatten onay">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="flex-1 text-sm text-foreground-muted">
            Ajan komut çalıştırmak için izin isteyince telefonuna Evet / Hayır gelsin.
          </Text>
          <NativeSwitch
            accessibilityLabel="Ajan onaylarını telefona gönder"
            value={approvals.data?.enabled === true}
            disabled={approvals.data === null}
            onValueChange={(enabled: boolean) => {
              void call("approvals/notify", { enabled }).then(approvals.reload);
            }}
          />
        </View>
      </Card>
    </>
  );
}
