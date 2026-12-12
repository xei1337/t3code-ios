import type { NotificationResponse } from "expo-notifications";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const openDatabaseAsync = vi.hoisted(() => vi.fn());
const mockPermissions = vi.hoisted(() => ({
  granted: true,
  canAskAgain: true,
  status: "granted",
}));
const scheduledList = vi.hoisted(() => [] as Array<unknown>);

vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
}));

vi.mock("expo-sqlite", () => ({ openDatabaseAsync }));

vi.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: {
    CALENDAR: "calendar",
    DAILY: "daily",
    TIME_INTERVAL: "timeInterval",
  },
  setNotificationCategoryAsync: vi.fn(async (identifier, actions, options) => ({
    identifier,
    actions,
    options,
  })),
  setNotificationChannelAsync: vi.fn(async () => null),
  getPermissionsAsync: vi.fn(async () => mockPermissions),
  requestPermissionsAsync: vi.fn(async () => mockPermissions),
  scheduleNotificationAsync: vi.fn(async (req) => {
    const id = `os-${scheduledList.length + 1}`;
    scheduledList.push({ id, req });
    return id;
  }),
  cancelScheduledNotificationAsync: vi.fn(async () => {}),
  cancelAllScheduledNotificationsAsync: vi.fn(async () => {}),
}));

import {
  _resetInteractiveNotificationStoreForTests,
  cancelInteractiveNotification,
  getInteractiveNotificationsSnapshot,
  handleWatchNotificationResponse,
  hydrateInteractiveNotifications,
  scheduleInteractiveNotification,
  setInteractiveNotificationServerSync,
} from "./interactiveNotificationStore";
import {
  registerWatchNotificationCategories,
  WATCH_ACTION_NO,
  WATCH_ACTION_YES,
  WATCH_INTERACTIVE_CATEGORY_ID,
  WATCH_NOTIFICATION_TEMPLATES,
} from "./watchNotificationCategories";

async function createSqliteBacking() {
  const { DatabaseSync } = await import("node:sqlite");
  const sqlite = new DatabaseSync(":memory:");
  const database = {
    execAsync: async (sql: string) => {
      sqlite.exec(sql);
    },
    runAsync: async (sql: string, ...args: Array<string | number | null>) =>
      sqlite.prepare(sql).run(...args),
    getFirstAsync: async (sql: string, ...args: Array<string | number | null>) =>
      sqlite.prepare(sql).get(...args),
    getAllAsync: async (sql: string, ...args: Array<string | number | null>) =>
      sqlite.prepare(sql).all(...args),
    closeAsync: async () => {
      sqlite.close();
    },
  };
  return { sqlite, database };
}

beforeEach(() => {
  vi.clearAllMocks();
  scheduledList.length = 0;
  mockPermissions.granted = true;
  mockPermissions.canAskAgain = true;
  (Platform as { OS: string }).OS = "ios";
  _resetInteractiveNotificationStoreForTests();
});

describe("Apple Watch interactive notification system", () => {
  it("registers UNNotificationCategory with EVET and HAYIR actions and exposes 6 templates", async () => {
    const category = await registerWatchNotificationCategories();
    expect(category?.identifier).toBe(WATCH_INTERACTIVE_CATEGORY_ID);
    expect(WATCH_INTERACTIVE_CATEGORY_ID).not.toMatch(/[:-]/);
    expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(
      WATCH_INTERACTIVE_CATEGORY_ID,
      [
        {
          identifier: WATCH_ACTION_YES,
          buttonTitle: "EVET",
          options: { opensAppToForeground: false, isAuthenticationRequired: false },
        },
        {
          identifier: WATCH_ACTION_NO,
          buttonTitle: "HAYIR",
          options: {
            opensAppToForeground: false,
            isDestructive: true,
            isAuthenticationRequired: false,
          },
        },
      ],
      expect.objectContaining({ showTitle: true }),
    );
    expect(WATCH_NOTIFICATION_TEMPLATES.map((t) => t.title)).toEqual([
      "Su içtin mi?",
      "Spora gidecek misin?",
      "Bugün ders çalıştın mı?",
      "Yemek yedin mi?",
      "Görevini tamamladın mı?",
      "İlaç veya vitamin aldın mı?",
    ]);
  });

  it("refuses scheduling when notification permission is denied", async () => {
    mockPermissions.granted = false;
    mockPermissions.canAskAgain = false;
    const res = await scheduleInteractiveNotification({
      title: "Su içtin mi?",
      body: "Bir bardak su iç.",
      scheduleKind: "once",
      delaySeconds: 5,
    });
    expect(res).toEqual({ ok: false, reason: "permission_denied", canAskAgain: false });
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("handles EVET (completion + memory + sync), HAYIR (follow-up reminder), daily repeat, cancel, and persistence across restart", async () => {
    const { database } = await createSqliteBacking();
    openDatabaseAsync.mockResolvedValue(database);

    const synced: Array<{ title: string; answer: string }> = [];
    setInteractiveNotificationServerSync(async (event) => {
      synced.push({ title: event.title, answer: event.answer });
    });

    // 1. Schedule daily repeating notification on iOS (calendar trigger with Watch category)
    const daily = await scheduleInteractiveNotification({
      title: "Spora gidecek misin?",
      body: "Bugünkü antrenmanını yapmaya hazır mısın?",
      scheduleKind: "daily",
      triggerHour: 18,
      triggerMinute: 30,
      repeatOnNoMinutes: 15,
    });
    expect(daily.ok).toBe(true);
    if (!daily.ok) return;
    expect(scheduledList[0]).toMatchObject({
      req: {
        content: {
          title: "Spora gidecek misin?",
          categoryIdentifier: WATCH_INTERACTIVE_CATEGORY_ID,
        },
        trigger: { type: "calendar", hour: 18, minute: 30, repeats: true },
      },
    });

    // 2. User taps HAYIR from Apple Watch -> records HAYIR + schedules 15-min follow-up reminder
    const noResponse = {
      actionIdentifier: WATCH_ACTION_NO,
      notification: {
        date: 1700000001,
        request: {
          identifier: daily.item.osIdentifier,
          content: {
            title: daily.item.title,
            body: daily.item.body,
            data: { t3InteractiveNotificationId: daily.item.id },
          },
        },
      },
    } as unknown as NotificationResponse;
    const noHist = await handleWatchNotificationResponse(noResponse);
    expect(noHist?.answer).toBe("HAYIR");
    expect(noHist?.taskCompleted).toBe(false);
    expect(noHist?.reminderScheduledId).not.toBeNull();
    expect(scheduledList).toHaveLength(2);
    expect(synced).toEqual([{ title: "Spora gidecek misin?", answer: "HAYIR" }]);

    // 3. User taps EVET on the follow-up reminder -> marks completed & logs memory event
    const reminderItem = getInteractiveNotificationsSnapshot().items.find(
      (entry) => entry.id === noHist?.reminderScheduledId,
    )!;
    const yesResponse = {
      actionIdentifier: WATCH_ACTION_YES,
      notification: {
        date: 1700000900,
        request: {
          identifier: reminderItem.osIdentifier,
          content: {
            title: reminderItem.title,
            body: reminderItem.body,
            data: { t3InteractiveNotificationId: reminderItem.id },
          },
        },
      },
    } as unknown as NotificationResponse;
    const yesHist = await handleWatchNotificationResponse(yesResponse);
    expect(yesHist?.answer).toBe("EVET");
    expect(yesHist?.taskCompleted).toBe(true);
    expect(yesHist?.memoryNote).toContain("Görev tamamlandı (EVET)");

    // 4. Cancel the daily schedule
    await cancelInteractiveNotification(daily.item.id);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      daily.item.osIdentifier,
    );

    // 5. Simulate full app restart by resetting in-memory store and re-hydrating from SQLite
    _resetInteractiveNotificationStoreForTests();
    expect(getInteractiveNotificationsSnapshot().items).toHaveLength(0);
    const rehydrated = await hydrateInteractiveNotifications();
    expect(rehydrated.hydrated).toBe(true);
    expect(rehydrated.items).toHaveLength(2);
    expect(rehydrated.history).toHaveLength(2);
    expect(rehydrated.items.find((i) => i.id === daily.item.id)?.status).toBe("cancelled");
    expect(rehydrated.items.find((i) => i.id === reminderItem.id)?.status).toBe("completed");
  });
});
