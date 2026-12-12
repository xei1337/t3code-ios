import * as Notifications from "expo-notifications";
import { msg, useGT, useMessages } from "gt-react-native";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Linking, Platform, View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { Chip } from "../../components/ui/Chip";
import * as Dialog from "../../components/ui/Dialog";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListRowLayout } from "../../components/ui/ListRowLayout";
import { Notice } from "../../components/ui/Notice";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { m as resolveMessage, type MessageResolver } from "../../i18n/messages";
import { SettingsSection } from "../settings/components/SettingsSection";
import {
  cancelAllInteractiveNotifications,
  cancelInteractiveNotification,
  getInteractiveNotificationsSnapshot,
  hydrateInteractiveNotifications,
  requestWatchNotificationPermissions,
  scheduleInteractiveNotification,
  subscribeInteractiveNotifications,
  type InteractiveNotificationRecord,
  type ScheduleKind,
} from "./interactiveNotificationStore";
import {
  WATCH_NOTIFICATION_TEMPLATES,
  type WatchNotificationTemplate,
} from "./watchNotificationCategories";

type PermissionState = "checking" | "granted" | "denied" | "unsupported";
type TimingPreset = "test5s" | "delay15m" | "daily";

function formatTimestamp(ms: number): string {
  try {
    return new Date(ms).toLocaleString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

function statusLabel(
  status: InteractiveNotificationRecord["status"],
  resolve: MessageResolver,
): string {
  switch (status) {
    case "completed":
      return resolve(msg("EVET: Tamamlandı"));
    case "declined":
      return resolve(msg("HAYIR: Ertelendi"));
    case "cancelled":
      return resolve(msg("İptal edildi"));
    case "pending":
      return resolve(msg("Bekliyor (EVET / HAYIR)"));
  }
}

function scheduleDescription(
  item: InteractiveNotificationRecord,
  resolve: MessageResolver,
): string {
  if (item.scheduleKind === "daily") {
    const hour = String(item.triggerHour ?? 9).padStart(2, "0");
    const minute = String(item.triggerMinute ?? 0).padStart(2, "0");
    return resolve(msg`Her gün ${{ hour }}:${{ minute }}`);
  }
  const seconds = item.delaySeconds ?? 5;
  return seconds >= 60
    ? resolve(msg`${{ minutes: Math.round(seconds / 60) }} dk sonra (tek sefer)`)
    : resolve(msg`${{ seconds }} sn sonra`);
}

function parseIntOr(raw: string, fallback: number, min: number, max: number): number {
  const num = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function NotificationCenterSection() {
  const gt = useGT();
  const m = useMessages();
  const store = useSyncExternalStore(
    subscribeInteractiveNotifications,
    getInteractiveNotificationsSnapshot,
    getInteractiveNotificationsSnapshot,
  );
  const [permission, setPermission] = useState<PermissionState>(() =>
    Platform.OS !== "ios" && Platform.OS !== "android" ? "unsupported" : "checking",
  );
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [title, setTitle] = useState(() => resolveMessage(msg("Spora gidecek misin?")));
  const [body, setBody] = useState(() =>
    resolveMessage(msg("Bugünkü antrenmanını yapmaya hazır mısın?")),
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | undefined>("sport");
  const [timingPreset, setTimingPreset] = useState<TimingPreset>("test5s");
  const [delayMinutesText, setDelayMinutesText] = useState("15");
  const [dailyHourText, setDailyHourText] = useState("09");
  const [dailyMinuteText, setDailyMinuteText] = useState("00");
  const [remindOnNoMinutesText, setRemindOnNoMinutesText] = useState("20");
  const [busy, setBusy] = useState(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hydrates SQLite notifications and checks native OS permission status on mount
  useEffect(() => {
    void hydrateInteractiveNotifications();
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    void Notifications.getPermissionsAsync()
      .then((res) => {
        setPermission(res.granted ? "granted" : "denied");
        setCanAskAgain(res.canAskAgain);
      })
      .catch(() => {
        setPermission("denied");
      });
  }, []);

  const handleRequestPermission = async () => {
    const res = await requestWatchNotificationPermissions();
    setPermission(res.granted ? "granted" : "denied");
    setCanAskAgain(res.canAskAgain);
    if (!res.granted && !res.canAskAgain) {
      Dialog.alert(
        gt`Bildirim İzni Kapalı`,
        gt`Apple Watch ve iPhone'da EVET / HAYIR bildirimlerini gösterebilmek için iOS Ayarlar üzerinden T3 Code bildirim iznini açın.`,
        [
          { text: gt`Vazgeç`, style: "cancel" },
          { text: gt`Ayarları Aç`, onPress: () => void Linking.openSettings() },
        ],
      );
    }
  };

  const applyTemplate = (tpl: WatchNotificationTemplate) => {
    setSelectedTemplateId(tpl.id);
    setTitle(m(tpl.title));
    setBody(m(tpl.body));
    setRemindOnNoMinutesText(String(tpl.defaultRemindOnNoMinutes));
  };

  const handleSchedule = async () => {
    if (!title.trim()) {
      Dialog.alert(gt`Başlık Gerekli`, gt`Lütfen bildirim başlığı yazın.`);
      return;
    }
    setBusy(true);
    let scheduleKind: ScheduleKind = "once";
    let delaySeconds: number | undefined = 5;
    let triggerHour: number | undefined;
    let triggerMinute: number | undefined;
    if (timingPreset === "delay15m") {
      scheduleKind = "once";
      delaySeconds = parseIntOr(delayMinutesText, 15, 1, 1440) * 60;
    } else if (timingPreset === "daily") {
      scheduleKind = "daily";
      delaySeconds = undefined;
      triggerHour = parseIntOr(dailyHourText, 9, 0, 23);
      triggerMinute = parseIntOr(dailyMinuteText, 0, 0, 59);
    }

    const result = await scheduleInteractiveNotification({
      title,
      body: body.trim() || gt`Saatinden EVET veya HAYIR seçerek yanıtla.`,
      templateId: selectedTemplateId,
      scheduleKind,
      delaySeconds,
      triggerHour,
      triggerMinute,
      repeatOnNoMinutes: parseIntOr(remindOnNoMinutesText, 0, 0, 720),
    }).catch(() => null);
    setBusy(false);

    if (result === null) {
      Dialog.alert(gt`Hata`, gt`Bildirim planlanırken bir hata oluştu.`);
      return;
    }

    if (!result.ok) {
      if (result.reason === "permission_denied") {
        setPermission("denied");
        setCanAskAgain(result.canAskAgain);
        Dialog.alert(
          gt`Bildirim İzni Gerekli`,
          gt`Bildirim planlamak için önce iPhone bildirim izni verin. İnternet olmadan da çalışır.`,
          [
            { text: gt`Kapat`, style: "cancel" },
            result.canAskAgain
              ? { text: gt`İzin İste`, onPress: () => void handleRequestPermission() }
              : { text: gt`Ayarları Aç`, onPress: () => void Linking.openSettings() },
          ],
        );
        return;
      }
      Dialog.alert(gt`Desteklenmiyor`, gt`Yerel bildirimler yalnızca iOS ve Android cihazlarda çalışır.`);
      return;
    }

    Dialog.alert(
      gt`Bildirim Planlandı`,
      gt`iPhone ve eşleşmiş Apple Watch ekranında EVET / HAYIR butonlarıyla görünecek (${{ schedule: scheduleDescription(result.item, m) }}).`,
    );
  };

  const activeItems = store.items.filter((item) => item.status !== "cancelled");

  return (
    <View className="gap-6">
      <SettingsSection
        title={gt`Apple Watch ve iPhone Bildirim Merkezi`}
        footer={gt`Tamamen ücretsiz iOS UserNotifications yerel altyapısı kullanır. İnternet veya Windows bilgisayar kapalıyken bile iPhone ve Apple Watch üzerinde EVET / HAYIR butonlarıyla çalışır.`}
      >
        {permission === "denied" ? (
          <View className="gap-3 p-3.5">
            <Notice
              tone="danger"
              icon="exclamationmark.triangle"
              message={gt`Bildirim izni verilmedi. İzin olmadan iPhone ve Apple Watch cihazına zamanlanmış bildirim gönderilemez.`}
            />
            <Button
              tone="primary"
              label={canAskAgain ? gt`Bildirim İzni Ver` : gt`iOS Ayarlarını Aç`}
              icon="bell.badge"
              fullWidth
              onPress={() => {
                if (canAskAgain) void handleRequestPermission();
                else void Linking.openSettings();
              }}
            />
          </View>
        ) : (
          <ListRowLayout
            icon={permission === "granted" ? "checkmark.circle.fill" : "clock"}
            label={gt`Yerel Bildirim İzni`}
            description={gt`EVET / HAYIR kategorisi (T3_WATCH_YES_NO) aktif`}
            detail={
              permission === "granted"
                ? gt`Açık`
                : permission === "unsupported"
                  ? gt`Web`
                  : gt`Kontrol`
            }
          />
        )}
      </SettingsSection>

      <SettingsSection title={gt`Hazır Şablonlar`}>
        <View className="flex-row flex-wrap gap-2 p-3.5">
          {WATCH_NOTIFICATION_TEMPLATES.map((tpl) => (
            <Chip
              key={tpl.id}
              label={m(tpl.title)}
              selected={selectedTemplateId === tpl.id}
              onPress={() => applyTemplate(tpl)}
            />
          ))}
        </View>
      </SettingsSection>

      <SettingsSection title={gt`Yeni Etkileşimli Bildirim Oluştur`}>
        <View className="gap-3 p-3.5">
          <View className="gap-1.5">
            <Text textRole="footnote" className="text-foreground-muted">
              {gt`Başlık`}
            </Text>
            <TextInput
              value={title}
              onChangeText={(next) => {
                setTitle(next);
                setSelectedTemplateId(undefined);
              }}
              placeholder={gt`Örn: Spora gidecek misin?`}
            />
          </View>
          <View className="gap-1.5">
            <Text textRole="footnote" className="text-foreground-muted">
              {gt`Mesaj`}
            </Text>
            <TextInput
              value={body}
              onChangeText={setBody}
              placeholder={gt`Bugünkü antrenmanını yapmaya hazır mısın?`}
              multiline
            />
          </View>
          <View className="gap-1.5">
            <Text textRole="footnote" className="text-foreground-muted">
              {gt`Zamanlama`}
            </Text>
            <SegmentedControl
              selected={timingPreset}
              onSelect={setTimingPreset}
              options={[
                { value: "test5s", label: gt`5 sn Test` },
                { value: "delay15m", label: gt`Dakika` },
                { value: "daily", label: gt`Her Gün` },
              ]}
            />
          </View>
          {timingPreset === "delay15m" ? (
            <View className="gap-1.5">
              <Text textRole="footnote" className="text-foreground-muted">
                {gt`Kaç dakika sonra?`}
              </Text>
              <TextInput
                value={delayMinutesText}
                onChangeText={setDelayMinutesText}
                keyboardType="number-pad"
                placeholder="15"
              />
            </View>
          ) : null}
          {timingPreset === "daily" ? (
            <View className="flex-row gap-3">
              <View className="flex-1 gap-1.5">
                <Text textRole="footnote" className="text-foreground-muted">
                  {gt`Saat (0-23)`}
                </Text>
                <TextInput
                  value={dailyHourText}
                  onChangeText={setDailyHourText}
                  keyboardType="number-pad"
                  placeholder="09"
                />
              </View>
              <View className="flex-1 gap-1.5">
                <Text textRole="footnote" className="text-foreground-muted">
                  {gt`Dakika (0-59)`}
                </Text>
                <TextInput
                  value={dailyMinuteText}
                  onChangeText={setDailyMinuteText}
                  keyboardType="number-pad"
                  placeholder="00"
                />
              </View>
            </View>
          ) : null}
          <View className="gap-1.5">
            <Text textRole="footnote" className="text-foreground-muted">
              {gt`HAYIR seçilirse yeniden hatırlatma (dakika, 0 kapalı)`}
            </Text>
            <TextInput
              value={remindOnNoMinutesText}
              onChangeText={setRemindOnNoMinutesText}
              keyboardType="number-pad"
              placeholder="20"
            />
          </View>
          <Button
            tone="primary"
            icon="bell.badge"
            label={gt`EVET / HAYIR Bildirimi Planla`}
            loading={busy}
            fullWidth
            onPress={() => void handleSchedule()}
          />
        </View>
      </SettingsSection>

      <SettingsSection title={gt`Bildirim Durumu (${{ count: activeItems.length }})`}>
        {activeItems.length === 0 ? (
          <ListRowLayout
            icon="clock"
            label={gt`Planlanmış bildirim yok`}
            description={gt`Yukarıdan bir şablon seçip 5 sn test veya günlük tekrar planlayabilirsiniz.`}
          />
        ) : (
          <>
            {activeItems.map((item) => (
              <ListActionRow
                key={item.id}
                icon={item.status === "completed" ? "checkmark.circle.fill" : "bell.badge"}
                label={item.title}
                description={gt`${{ status: statusLabel(item.status, m) }} · ${{ schedule: scheduleDescription(item, m) }} · Dokun: İptal Et`}
                detail={item.lastAnsweredAt ? formatTimestamp(item.lastAnsweredAt) : undefined}
                onPress={() => void cancelInteractiveNotification(item.id)}
              />
            ))}
            <ListActionRow
              tone="danger"
              icon="slash.circle"
              label={gt`Tüm Planlı Bildirimleri İptal Et`}
              onPress={() => void cancelAllInteractiveNotifications()}
            />
          </>
        )}
      </SettingsSection>

      <SettingsSection title={gt`Cevap Geçmişi ve T3 Hafıza (${{ count: store.history.length }})`}>
        {store.history.length === 0 ? (
          <ListRowLayout
            icon="brain"
            label={gt`Henüz yanıt yok`}
            description={gt`Apple Watch veya iPhone bildiriminde EVET / HAYIR seçtiğinizde yanıt zamanı ve hafıza kaydı burada saklanır.`}
          />
        ) : (
          store.history.map((entry) => (
            <ListRowLayout
              key={entry.id}
              icon={entry.answer === "EVET" ? "checkmark.circle" : "clock"}
              label={`${entry.answer}: ${entry.title}`}
              description={entry.memoryNote}
              detail={formatTimestamp(entry.respondedAt)}
            />
          ))
        )}
      </SettingsSection>
    </View>
  );
}
