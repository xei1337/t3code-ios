/** Phone side of the Personal OS routes served by the paired computer. */
import type { PreparedConnection } from "@t3tools/client-runtime/connection";
import { buildEnvironmentAuthHeaders } from "@t3tools/client-runtime/state/environmentHttpAuth";
import { ManagedRelay } from "@t3tools/client-runtime/relay";
import * as Effect from "effect/Effect";
import { useEffect, useEffectEvent, useState } from "react";

import { runtime } from "../../lib/runtime";
import type { ShiftKind } from "./shiftWeek";

export type { ShiftKind };

export const SHIFT_LABELS: Record<ShiftKind, string> = {
  day: "Gündüz",
  evening: "Akşam",
  night: "Gece",
  off: "İzin",
};

export interface ShiftData {
  readonly today: string;
  readonly schedule: ReadonlyArray<{
    readonly date: string;
    readonly shiftKind: ShiftKind;
    readonly source: "exception" | "template" | "default_off";
    readonly startMinute: number | null;
    readonly endMinute: number | null;
  }>;
  readonly insights: ReadonlyArray<{ readonly ruleId: string; readonly recommendation: string }>;
}

export interface NewsData {
  readonly items: ReadonlyArray<{
    readonly dedupHash: string;
    readonly title: string;
    readonly url: string;
    readonly imageUrl: string | null;
  }>;
}

export interface HealthDay {
  readonly day: string;
  readonly steps: number | null;
  readonly activeKcal: number | null;
  readonly exerciseMin: number | null;
  readonly standHours: number | null;
  readonly distanceM: number | null;
  readonly sleepHours: number | null;
  readonly restingHeartRate: number | null;
  readonly hrvMs: number | null;
}

export interface HealthData {
  readonly days: ReadonlyArray<HealthDay>;
  readonly lastSampleAtMs: number | null;
  readonly workouts: ReadonlyArray<{
    readonly startMs: number;
    readonly activityType: string;
    readonly durationSeconds: number;
    readonly kcal: number | null;
    readonly distanceM: number | null;
    readonly avgHeartRate: number | null;
  }>;
  readonly body: ReadonlyArray<{ readonly type: string; readonly value: number }>;
  readonly nutrition: {
    readonly waterMl: number;
    readonly meals: ReadonlyArray<{
      readonly id: string;
      readonly title: string;
      readonly kcalMin: number;
      readonly kcalMax: number;
    }>;
  };
}

export type Call = <T>(path: string, body?: unknown) => Promise<T | null>;

/** Signs with the same credential the app already uses for this computer. Null means it failed. */
export const callWith =
  (prepared: PreparedConnection): Call =>
  async <T>(path: string, body?: unknown) => {
    try {
      const url = new URL(`/api/personal-os/${path}`, prepared.httpBaseUrl).toString();
      const method = body === undefined ? "GET" : "POST";
      const headers = await runtime.runPromise(
        Effect.serviceOption(ManagedRelay.ManagedRelayDpopSigner).pipe(
          Effect.flatMap((signer) =>
            buildEnvironmentAuthHeaders(prepared.httpAuthorization, method, url, signer),
          ),
        ),
      );
      const response = await fetch(url, {
        method,
        credentials: prepared.httpAuthorization === null ? "include" : "omit",
        headers: {
          ...headers,
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return response.ok ? ((await response.json()) as T) : null;
    } catch {
      return null;
    }
  };

const REFRESH_MS = 60_000;

export function useData<T>(call: Call, path: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const load = async (from: string) => {
    const next = await call<T>(from);
    setFailed(next === null);
    if (next !== null) setData(next);
  };
  const poll = useEffectEvent((from: string) => void load(from));

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- polls the computer while open.
  useEffect(() => {
    const first = setTimeout(() => poll(path), 0);
    const timer = setInterval(() => poll(path), REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [path]);

  return { data, failed, reload: () => load(path) };
}

/** The phone's calendar day, not UTC's. */
export const localToday = () => new Date().toLocaleDateString("sv-SE");

/** Without the offset the computer would cut the days at UTC midnight. */
export const healthOverviewPath = () =>
  `health/overview?utcOffsetMinutes=${-new Date().getTimezoneOffset()}`;
