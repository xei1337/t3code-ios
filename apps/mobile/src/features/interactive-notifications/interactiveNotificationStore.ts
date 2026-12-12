import * as Notifications from "expo-notifications";
import type { SQLiteDatabase } from "expo-sqlite";
import { msg } from "gt-react-native";
import { Platform } from "react-native";

import { m } from "../../i18n/messages";

import {
  registerWatchNotificationCategories,
  WATCH_ACTION_NO,
  WATCH_ACTION_YES,
  WATCH_ANDROID_CHANNEL_ID,
  WATCH_INTERACTIVE_CATEGORY_ID,
} from "./watchNotificationCategories";

const DATABASE_NAME = "t3code-client.db";

export type InteractiveNotificationStatus = "pending" | "completed" | "declined" | "cancelled";
export type InteractiveAnswer = "EVET" | "HAYIR";
export type ScheduleKind = "once" | "daily";

export interface InteractiveNotificationRecord {
  readonly id: string;
  readonly osIdentifier: string;
  readonly templateId: string | null;
  readonly title: string;
  readonly body: string;
  readonly scheduleKind: ScheduleKind;
  readonly triggerHour: number | null;
  readonly triggerMinute: number | null;
  readonly delaySeconds: number | null;
  readonly repeatOnNoMinutes: number;
  readonly status: InteractiveNotificationStatus;
  readonly lastAnswer: InteractiveAnswer | null;
  readonly lastAnsweredAt: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface InteractiveNotificationHistoryItem {
  readonly id: string;
  readonly notificationId: string;
  readonly title: string;
  readonly answer: InteractiveAnswer;
  readonly actionIdentifier: string;
  readonly taskCompleted: boolean;
  readonly reminderScheduledId: string | null;
  readonly memoryNote: string;
  readonly respondedAt: number;
}

export interface InteractiveNotificationSnapshot {
  readonly hydrated: boolean;
  readonly items: ReadonlyArray<InteractiveNotificationRecord>;
  readonly history: ReadonlyArray<InteractiveNotificationHistoryItem>;
}

export type ScheduleInteractiveResult =
  | { readonly ok: true; readonly item: InteractiveNotificationRecord }
  | { readonly ok: false; readonly reason: "permission_denied"; readonly canAskAgain: boolean }
  | { readonly ok: false; readonly reason: "unsupported" };

export type ServerSyncHandler = (event: {
  readonly notificationId: string;
  readonly title: string;
  readonly answer: InteractiveAnswer;
  readonly respondedAtMs: number;
}) => Promise<void>;

interface NotificationRow {
  readonly id: string;
  readonly os_identifier: string;
  readonly template_id: string | null;
  readonly title: string;
  readonly body: string;
  readonly schedule_kind: ScheduleKind;
  readonly trigger_hour: number | null;
  readonly trigger_minute: number | null;
  readonly delay_seconds: number | null;
  readonly repeat_on_no_minutes: number;
  readonly status: InteractiveNotificationStatus;
  readonly last_answer: InteractiveAnswer | null;
  readonly last_answered_at: number | null;
  readonly created_at: number;
  readonly updated_at: number;
}

interface HistoryRow {
  readonly id: string;
  readonly notification_id: string;
  readonly title: string;
  readonly answer: InteractiveAnswer;
  readonly action_identifier: string;
  readonly task_completed: number;
  readonly reminder_scheduled_id: string | null;
  readonly memory_note: string;
  readonly responded_at: number;
}

let dbPromise: Promise<SQLiteDatabase> | null = null;
let snapshot: InteractiveNotificationSnapshot = {
  hydrated: false,
  items: [],
  history: [],
};
const listeners = new Set<() => void>();
const handledActionKeys = new Set<string>();
let serverSyncHandler: ServerSyncHandler | null = null;

function notifyListeners() {
  for (const listener of listeners) listener();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(16).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

async function openDb(): Promise<SQLiteDatabase> {
  if (dbPromise !== null) return dbPromise;
  dbPromise = (async () => {
    const SQLite = await import("expo-sqlite");
    const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS interactive_notifications (
        id TEXT PRIMARY KEY,
        os_identifier TEXT NOT NULL,
        template_id TEXT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        schedule_kind TEXT NOT NULL,
        trigger_hour INTEGER,
        trigger_minute INTEGER,
        delay_seconds INTEGER,
        repeat_on_no_minutes INTEGER NOT NULL,
        status TEXT NOT NULL,
        last_answer TEXT,
        last_answered_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS interactive_notification_history (
        id TEXT PRIMARY KEY,
        notification_id TEXT NOT NULL,
        title TEXT NOT NULL,
        answer TEXT NOT NULL,
        action_identifier TEXT NOT NULL,
        task_completed INTEGER NOT NULL,
        reminder_scheduled_id TEXT,
        memory_note TEXT NOT NULL,
        responded_at INTEGER NOT NULL
      );
    `);
    return db;
  })();
  return dbPromise;
}

function mapNotificationRow(row: NotificationRow): InteractiveNotificationRecord {
  return {
    id: row.id,
    osIdentifier: row.os_identifier,
    templateId: row.template_id,
    title: row.title,
    body: row.body,
    scheduleKind: row.schedule_kind,
    triggerHour: row.trigger_hour,
    triggerMinute: row.trigger_minute,
    delaySeconds: row.delay_seconds,
    repeatOnNoMinutes: row.repeat_on_no_minutes,
    status: row.status,
    lastAnswer: row.last_answer,
    lastAnsweredAt: row.last_answered_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapHistoryRow(row: HistoryRow): InteractiveNotificationHistoryItem {
  return {
    id: row.id,
    notificationId: row.notification_id,
    title: row.title,
    answer: row.answer,
    actionIdentifier: row.action_identifier,
    taskCompleted: row.task_completed === 1,
    reminderScheduledId: row.reminder_scheduled_id,
    memoryNote: row.memory_note,
    respondedAt: row.responded_at,
  };
}

async function reloadFromDb(): Promise<InteractiveNotificationSnapshot> {
  const db = await openDb();
  const itemRows = await db.getAllAsync<NotificationRow>(
    "SELECT * FROM interactive_notifications ORDER BY created_at DESC LIMIT 100",
  );
  const historyRows = await db.getAllAsync<HistoryRow>(
    "SELECT * FROM interactive_notification_history ORDER BY responded_at DESC LIMIT 100",
  );
  snapshot = {
    hydrated: true,
    items: itemRows.map(mapNotificationRow),
    history: historyRows.map(mapHistoryRow),
  };
  notifyListeners();
  return snapshot;
}

export function subscribeInteractiveNotifications(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getInteractiveNotificationsSnapshot(): InteractiveNotificationSnapshot {
  return snapshot;
}

export function setInteractiveNotificationServerSync(handler: ServerSyncHandler | null): void {
  serverSyncHandler = handler;
}

export async function hydrateInteractiveNotifications(): Promise<InteractiveNotificationSnapshot> {
  try {
    return await reloadFromDb();
  } catch (error) {
    console.warn("[interactive-notifications] sqlite hydrate failed", error);
    return snapshot;
  }
}

export async function requestWatchNotificationPermissions(): Promise<{
  readonly granted: boolean;
  readonly canAskAgain: boolean;
}> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return { granted: false, canAskAgain: false };
  }
  await registerWatchNotificationCategories();
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) {
    return { granted: true, canAskAgain: existing.canAskAgain };
  }
  if (!existing.canAskAgain) {
    return { granted: false, canAskAgain: false };
  }
  const requested = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowBadge: true,
      allowSound: true,
    },
  });
  return { granted: requested.granted, canAskAgain: requested.canAskAgain };
}

function buildTrigger(input: {
  readonly scheduleKind: ScheduleKind;
  readonly delaySeconds?: number | undefined;
  readonly triggerHour?: number | undefined;
  readonly triggerMinute?: number | undefined;
}): Notifications.NotificationTriggerInput {
  if (input.scheduleKind === "daily") {
    const hour = Math.min(23, Math.max(0, Math.floor(input.triggerHour ?? 9)));
    const minute = Math.min(59, Math.max(0, Math.floor(input.triggerMinute ?? 0)));
    if (Platform.OS === "ios") {
      return {
        type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
        hour,
        minute,
        repeats: true,
      };
    }
    return {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: WATCH_ANDROID_CHANNEL_ID,
    };
  }
  const seconds = Math.max(1, Math.round(input.delaySeconds ?? 5));
  return {
    type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
    seconds,
    repeats: false,
    ...(Platform.OS === "android" ? { channelId: WATCH_ANDROID_CHANNEL_ID } : {}),
  };
}

export async function scheduleInteractiveNotification(input: {
  readonly title: string;
  readonly body: string;
  readonly templateId?: string | undefined;
  readonly scheduleKind: ScheduleKind;
  readonly delaySeconds?: number | undefined;
  readonly triggerHour?: number | undefined;
  readonly triggerMinute?: number | undefined;
  readonly repeatOnNoMinutes?: number | undefined;
}): Promise<ScheduleInteractiveResult> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return { ok: false, reason: "unsupported" };
  }
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    return {
      ok: false,
      reason: "permission_denied",
      canAskAgain: permission.canAskAgain,
    };
  }

  await registerWatchNotificationCategories();
  const id = makeId("wnotif");
  const repeatOnNoMinutes = Math.max(0, Math.round(input.repeatOnNoMinutes ?? 0));
  const title = input.title.trim();
  const body = input.body.trim();
  const trigger = buildTrigger(input);

  const osIdentifier = await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
      categoryIdentifier: WATCH_INTERACTIVE_CATEGORY_ID,
      data: {
        t3InteractiveNotificationId: id,
        t3NotificationTitle: title,
        t3NotificationBody: body,
        t3RepeatOnNoMinutes: repeatOnNoMinutes,
      },
    },
    trigger,
  });

  const now = Date.now();
  const db = await openDb();
  const triggerHour = input.scheduleKind === "daily" ? (input.triggerHour ?? 9) : null;
  const triggerMinute = input.scheduleKind === "daily" ? (input.triggerMinute ?? 0) : null;
  const delaySeconds = input.scheduleKind === "once" ? Math.max(1, Math.round(input.delaySeconds ?? 5)) : null;

  await db.runAsync(
    `INSERT INTO interactive_notifications (
      id, os_identifier, template_id, title, body, schedule_kind,
      trigger_hour, trigger_minute, delay_seconds, repeat_on_no_minutes,
      status, last_answer, last_answered_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    osIdentifier,
    input.templateId ?? null,
    title,
    body,
    input.scheduleKind,
    triggerHour,
    triggerMinute,
    delaySeconds,
    repeatOnNoMinutes,
    "pending",
    null,
    null,
    now,
    now,
  );

  await reloadFromDb();
  const created = snapshot.items.find((entry) => entry.id === id)!;
  return { ok: true, item: created };
}

export function isWatchInteractiveNotificationResponse(
  response: Notifications.NotificationResponse,
): boolean {
  if (
    response.actionIdentifier === WATCH_ACTION_YES ||
    response.actionIdentifier === WATCH_ACTION_NO
  ) {
    return true;
  }
  const data = response.notification.request.content.data as Record<string, unknown> | undefined;
  return typeof data?.t3InteractiveNotificationId === "string";
}

export async function handleWatchNotificationResponse(
  response: Notifications.NotificationResponse,
): Promise<InteractiveNotificationHistoryItem | null> {
  const answer: InteractiveAnswer | null =
    response.actionIdentifier === WATCH_ACTION_YES
      ? "EVET"
      : response.actionIdentifier === WATCH_ACTION_NO
        ? "HAYIR"
        : null;
  if (answer === null) return null;

  const osIdentifier = response.notification.request.identifier;
  const dedupKey = `${osIdentifier}:${response.actionIdentifier}:${response.notification.date}`;
  if (handledActionKeys.has(dedupKey)) return null;
  handledActionKeys.add(dedupKey);

  const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
  const db = await openDb();
  const dataId =
    typeof data.t3InteractiveNotificationId === "string" ? data.t3InteractiveNotificationId : null;

  const existingRow =
    dataId !== null
      ? await db.getFirstAsync<NotificationRow>(
          "SELECT * FROM interactive_notifications WHERE id = ?",
          dataId,
        )
      : await db.getFirstAsync<NotificationRow>(
          "SELECT * FROM interactive_notifications WHERE os_identifier = ?",
          osIdentifier,
        );

  const notificationId = existingRow?.id ?? dataId ?? osIdentifier;
  const title =
    existingRow?.title ??
    (typeof data.t3NotificationTitle === "string"
      ? data.t3NotificationTitle
      : (response.notification.request.content.title ?? m(msg("T3 Bildirimi"))));
  const body =
    existingRow?.body ??
    (typeof data.t3NotificationBody === "string"
      ? data.t3NotificationBody
      : (response.notification.request.content.body ?? ""));
  const repeatOnNoMinutes =
    existingRow?.repeat_on_no_minutes ??
    (typeof data.t3RepeatOnNoMinutes === "number" ? data.t3RepeatOnNoMinutes : 0);

  const now = Date.now();
  const isoTime = new Date(now).toISOString();
  const nextStatus: InteractiveNotificationStatus = answer === "EVET" ? "completed" : "declined";
  const taskCompleted = answer === "EVET";
  let reminderScheduledId: string | null = null;

  if (existingRow !== undefined && existingRow !== null) {
    await db.runAsync(
      `UPDATE interactive_notifications
       SET status = ?, last_answer = ?, last_answered_at = ?, updated_at = ?
       WHERE id = ?`,
      nextStatus,
      answer,
      now,
      now,
      existingRow.id,
    );
  }

  if (answer === "HAYIR" && repeatOnNoMinutes > 0) {
    const reminderResult = await scheduleInteractiveNotification({
      title: m(msg`Hatırlatma: ${{ title }}`),
      body: body || m(msg("Daha sonra tekrar kontrol et.")),
      scheduleKind: "once",
      delaySeconds: repeatOnNoMinutes * 60,
      repeatOnNoMinutes,
    });
    if (reminderResult.ok) {
      reminderScheduledId = reminderResult.item.id;
    }
  }

  const memoryNote = taskCompleted
    ? m(msg`Görev tamamlandı (EVET): ${{ title }} (${{ time: isoTime }})`)
    : reminderScheduledId !== null
      ? m(
          msg`HAYIR yanıtı kaydedildi ve ${{ minutes: repeatOnNoMinutes }} dk sonra hatırlatma planlandı: ${{ title }} (${{ time: isoTime }})`,
        )
      : m(msg`HAYIR yanıtı kaydedildi: ${{ title }} (${{ time: isoTime }})`);

  const historyId = makeId("whist");
  await db.runAsync(
    `INSERT INTO interactive_notification_history (
      id, notification_id, title, answer, action_identifier,
      task_completed, reminder_scheduled_id, memory_note, responded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    historyId,
    notificationId,
    title,
    answer,
    response.actionIdentifier,
    taskCompleted ? 1 : 0,
    reminderScheduledId,
    memoryNote,
    now,
  );

  await reloadFromDb();

  if (serverSyncHandler !== null) {
    void serverSyncHandler({
      notificationId,
      title,
      answer,
      respondedAtMs: now,
    }).catch(() => {});
  }

  return snapshot.history.find((entry) => entry.id === historyId) ?? null;
}

export async function cancelInteractiveNotification(id: string): Promise<void> {
  const db = await openDb();
  const row = await db.getFirstAsync<NotificationRow>(
    "SELECT * FROM interactive_notifications WHERE id = ?",
    id,
  );
  if (row?.os_identifier) {
    await Notifications.cancelScheduledNotificationAsync(row.os_identifier).catch(() => {});
  }
  await db.runAsync(
    "UPDATE interactive_notifications SET status = 'cancelled', updated_at = ? WHERE id = ?",
    Date.now(),
    id,
  );
  await reloadFromDb();
}

export async function cancelAllInteractiveNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
  const db = await openDb();
  await db.runAsync(
    "UPDATE interactive_notifications SET status = 'cancelled', updated_at = ? WHERE status = 'pending'",
    Date.now(),
  );
  await reloadFromDb();
}

export function _resetInteractiveNotificationStoreForTests(): void {
  dbPromise = null;
  handledActionKeys.clear();
  serverSyncHandler = null;
  snapshot = { hydrated: false, items: [], history: [] };
  notifyListeners();
}
