/**
 * Shows the computer's notifications as this app's own. iOS only lets an app without a paid
 * developer account do this while it is running, so the inbox is read while the app is open.
 */
import * as Notifications from "expo-notifications";
import * as Option from "effect/Option";
import { useEffect, useEffectEvent } from "react";
import { AppState, Platform } from "react-native";

import { usePreparedConnection } from "../../state/session";
import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";
import { callWith } from "./personalOs";

const CATEGORY = "t3-approval";
const POLL_MS = 15_000;

interface Item {
  readonly id: number;
  readonly title?: string;
  readonly message: string;
  readonly actions?: ReadonlyArray<{ readonly url: string }>;
}

export function AppNotifications() {
  const { savedConnectionsById } = useSavedRemoteConnections();
  const environmentId = Object.values(savedConnectionsById)[0]?.environmentId ?? null;
  const prepared = usePreparedConnection(environmentId);

  const collect = useEffectEvent(async () => {
    if (Option.isNone(prepared) || AppState.currentState !== "active") return;
    // Asking the computer for the inbox stops its other channel, so only do it when allowed.
    if (!(await Notifications.requestPermissionsAsync()).granted) return;
    const call = callWith(prepared.value);
    const items = (await call<{ items: ReadonlyArray<Item> }>("notifications"))?.items;
    const last = items?.at(-1);
    if (!items || !last) return;
    for (const item of items) {
      await Notifications.scheduleNotificationAsync({
        identifier: `t3-inbox-${item.id}`,
        content: {
          title: item.title ?? "T3 Code",
          body: item.message,
          sound: true,
          data: { urls: item.actions?.map((action) => action.url) ?? [] },
          ...(item.actions?.length === 2 ? { categoryIdentifier: CATEGORY } : {}),
        },
        trigger: null,
      });
    }
    await call("notifications/shown", { upTo: last.id });
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the computer while open.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    void Notifications.setNotificationCategoryAsync(
      CATEGORY,
      ["Evet", "Hayır"].map((buttonTitle, index) => ({
        identifier: String(index),
        buttonTitle,
        options: { opensAppToForeground: false },
      })),
    );
    // The buttons carry the computer's own answer links, one per approval.
    const answers = Notifications.addNotificationResponseReceivedListener((response) => {
      const { content } = response.notification.request;
      if (content.categoryIdentifier !== CATEGORY) return;
      const urls = content.data?.urls as ReadonlyArray<string> | undefined;
      const url = urls?.[Number(response.actionIdentifier)];
      if (url) void fetch(url, { method: "POST" }).catch(() => {});
    });
    const first = setTimeout(() => void collect(), 2_000);
    const timer = setInterval(() => void collect(), POLL_MS);
    const resumed = AppState.addEventListener("change", () => void collect());
    return () => {
      answers.remove();
      resumed.remove();
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  return null;
}
