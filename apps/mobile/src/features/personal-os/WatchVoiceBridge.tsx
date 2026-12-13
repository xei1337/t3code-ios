import { requireOptionalNativeModule, type EventSubscription } from "expo";
import * as Option from "effect/Option";
import { useEffect, useEffectEvent } from "react";
import { Platform } from "react-native";

import { usePreparedConnection } from "../../state/session";
import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";
import { callWith } from "./personalOs";

interface Question {
  readonly id: string;
  readonly text: string;
  readonly history: ReadonlyArray<{ readonly role: string; readonly text: string }>;
}

interface WatchLinkModule {
  addListener(event: "onQuestion", listener: (question: Question) => void): EventSubscription;
  reply(id: string, text: string): void;
}

const watchLink =
  Platform.OS === "ios" ? requireOptionalNativeModule<WatchLinkModule>("T3WatchLink") : null;

/** Answers questions spoken on the watch by asking the first saved computer. */
export function WatchVoiceBridge() {
  const { savedConnectionsById } = useSavedRemoteConnections();
  const environmentId = Object.values(savedConnectionsById)[0]?.environmentId ?? null;
  const prepared = usePreparedConnection(environmentId);
  const ready = Option.isSome(prepared);

  const answer = useEffectEvent(async ({ id, text, history }: Question) => {
    if (!watchLink || Option.isNone(prepared)) return;
    const response = await callWith(prepared.value)<{ readonly reply: string }>("voice", {
      text,
      history,
    });
    watchLink.reply(id, response?.reply ?? "Bilgisayara ulaşamadım.");
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to the watch.
  useEffect(() => {
    // Subscribing releases queued questions, so wait until there is a computer to ask.
    if (!watchLink || !ready) return;
    const subscription = watchLink.addListener("onQuestion", (question) => void answer(question));
    return () => subscription.remove();
  }, [ready]);

  return null;
}
