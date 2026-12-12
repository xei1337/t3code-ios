import * as Notifications from "expo-notifications";
import { msg } from "gt-react-native";
import { Platform } from "react-native";

import { m } from "../../i18n/messages";

/**
 * Category & action identifiers follow expo-notifications' constraint: no `:` or `-` characters.
 * On iOS, notifications with this category automatically mirror `EVET` and `HAYIR` buttons onto
 * the paired Apple Watch and route responses to UNUserNotificationCenterDelegate.
 */
export const WATCH_INTERACTIVE_CATEGORY_ID = "T3_WATCH_YES_NO";
export const WATCH_ACTION_YES = "T3_ACTION_YES";
export const WATCH_ACTION_NO = "T3_ACTION_NO";
export const WATCH_ANDROID_CHANNEL_ID = "interactive-habits";

export interface WatchNotificationTemplate {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly defaultRemindOnNoMinutes: number;
}

export const WATCH_NOTIFICATION_TEMPLATES: ReadonlyArray<WatchNotificationTemplate> = [
  {
    id: "water",
    title: msg("Su içtin mi?"),
    body: msg("Günlük su hedefin için bir bardak su içmeyi unutma."),
    defaultRemindOnNoMinutes: 20,
  },
  {
    id: "sport",
    title: msg("Spora gidecek misin?"),
    body: msg("Bugünkü antrenmanını yapmaya hazır mısın?"),
    defaultRemindOnNoMinutes: 30,
  },
  {
    id: "study",
    title: msg("Bugün ders çalıştın mı?"),
    body: msg("Planladığın çalışma oturumunu tamamladın mı?"),
    defaultRemindOnNoMinutes: 30,
  },
  {
    id: "meal",
    title: msg("Yemek yedin mi?"),
    body: msg("Öğün düzenini korumak için dengeli bir öğün aldın mı?"),
    defaultRemindOnNoMinutes: 25,
  },
  {
    id: "task",
    title: msg("Görevini tamamladın mı?"),
    body: msg("Öncelikli görevini tamamladıysan saatinden EVET ile işaretle."),
    defaultRemindOnNoMinutes: 20,
  },
  {
    id: "medicine",
    title: msg("İlaç veya vitamin aldın mı?"),
    body: msg("Günlük ilaç veya vitamin dozunu aldın mı?"),
    defaultRemindOnNoMinutes: 10,
  },
];

export async function registerWatchNotificationCategories(): Promise<Notifications.NotificationCategory | null> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return null;
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(WATCH_ANDROID_CHANNEL_ID, {
      name: m(msg("Etkileşimli Bildirimler")),
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  return Notifications.setNotificationCategoryAsync(
    WATCH_INTERACTIVE_CATEGORY_ID,
    [
      {
        identifier: WATCH_ACTION_YES,
        buttonTitle: m(msg("EVET")),
        options: {
          opensAppToForeground: false,
          isAuthenticationRequired: false,
        },
      },
      {
        identifier: WATCH_ACTION_NO,
        buttonTitle: m(msg("HAYIR")),
        options: {
          opensAppToForeground: false,
          isDestructive: true,
          isAuthenticationRequired: false,
        },
      },
    ],
    {
      showTitle: true,
      showSubtitle: true,
      allowInCarPlay: false,
    },
  );
}
