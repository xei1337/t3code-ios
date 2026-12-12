import { assert, describe, it } from "@effect/vitest";
import {
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  ThreadId,
  TrimmedNonEmptyString,
  type ModelSelection,
  type OrchestrationV2DomainEvent,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as Scheduler from "../scheduling/Scheduler.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";
import * as UsageLimitRecoveryWorker from "./UsageLimitRecoveryWorker.ts";
import { limitRecoveryCommand, selectAutoFallbackModel } from "./UsageLimitRecoveryWorker.ts";

it.effect("idle sweeps skip SQL until the next wake time or a relevant event", () =>
  Effect.gen(function* () {
    yield* TestClock.setTime(Date.parse("2026-07-01T09:00:00.000Z"));
    const startMs = Date.parse("2026-07-01T09:00:00.000Z");
    const queries = yield* Queue.unbounded<number>();
    const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
    const layer = UsageLimitRecoveryWorker.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          Scheduler.layer,
          Layer.mock(ProjectionStore.ProjectionStoreV2)({
            getLimitRecoveryCandidates: () =>
              Clock.currentTimeMillis.pipe(
                Effect.flatMap((nowMs) => Queue.offer(queries, nowMs - startMs)),
                Effect.as([]),
              ),
            // One armed thread resets at 60s.
            getLimitRecoveryWakeAt: (now) =>
              Effect.succeed(
                DateTime.toEpochMillis(now) < startMs + 60_000 ? startMs + 60_000 : null,
              ),
          }),
          Layer.mock(ThreadManagement.ThreadManagementService)({}),
          Layer.mock(Orchestrator.OrchestratorV2)({
            streamDomainEvents: Stream.fromQueue(events),
          }),
          Layer.mock(ServerSettings.ServerSettingsService)({
            getSettings: Effect.succeed({
              autoResumeLimitedThreads: true,
              autoSwitchLimitedThreads: false,
              fallbackModelSelection: null,
              snoozeLimitedThreads: false,
            } as never),
            streamChanges: Stream.never,
          }),
        ),
      ),
    );
    yield* Effect.gen(function* () {
      assert.equal(yield* Queue.take(queries), 0);
      // Eleven idle ticks before the recorded wake time, then the wake tick itself.
      yield* TestClock.adjust("60 seconds");
      assert.equal(yield* Queue.take(queries), 60_000);
      yield* Queue.offer(events, {
        type: "turn-item.updated",
        payload: { type: "assistant_message" },
      } as never);
      yield* TestClock.adjust("30 seconds");
      yield* Queue.offer(events, { type: "run.updated", payload: { status: "failed" } } as never);
      yield* TestClock.adjust("5 seconds");
      // A streaming item at 90s does not wake it; the failed run does on the 95s tick.
      assert.equal(yield* Queue.take(queries), 95_000);
    }).pipe(Effect.provide(layer));
  }),
);

const HOUR_MS = 60 * 60 * 1000;
const nowMs = Date.parse("2026-10-19T12:00:00.000Z");

const failedThread = (failedAgoMs: number, resetAgoMs: number) => {
  const failedAt = DateTime.makeUnsafe(nowMs - failedAgoMs);
  const candidate: ProjectionStore.ProjectionLimitRecoveryCandidate = {
    id: ThreadId.make("thread:limited"),
    providerInstanceId: ProviderInstanceId.make("claudeAgent"),
    status: "failed",
    lastErrorClass: "usage_limit",
    usageLimitResetAt: DateTime.formatIso(DateTime.makeUnsafe(nowMs - resetAgoMs)),
    latestRunId: RunId.make("run:limited"),
    latestRunCompletedAt: failedAt,
    updatedAt: failedAt,
    archivedAt: null,
    settledOverride: null,
    pendingRuntimeRequest: null,
    limitRecovery: null,
    snoozedUntil: null,
  };
  return candidate;
};

describe("limitRecoveryCommand arming", () => {
  it("does not freshly arm a failure whose reset passed days ago", () => {
    const thread = failedThread(5 * 24 * HOUR_MS, 4 * 24 * HOUR_MS);
    assert.isNull(limitRecoveryCommand(thread, true, nowMs));
    assert.isNull(limitRecoveryCommand(thread, true, nowMs, true));
  });

  it("still arms a failure whose reset only just passed", () => {
    const thread = failedThread(6 * HOUR_MS, HOUR_MS);
    const arm = limitRecoveryCommand(thread, true, nowMs);
    assert.equal(arm?.type, "thread.metadata.update");
  });

  it("dispatches immediately to fallbackModelSelection when autoSwitch is enabled", () => {
    const thread = { ...failedThread(0, -HOUR_MS), usageLimitResetAt: null };
    const fallback: ModelSelection = {
      instanceId: ProviderInstanceId.make("antigravity"),
      model: TrimmedNonEmptyString.make("gemini-2.5-pro"),
    };
    const cmd = limitRecoveryCommand(thread, false, nowMs, false, true, fallback);
    assert.equal(cmd?.type, "message.dispatch");
    if (cmd?.type === "message.dispatch") {
      assert.deepEqual(cmd.modelSelection, fallback);
      assert.equal(cmd.dispatchMode.type, "start_immediately");
    }
  });

  it("does not loop if the fallback provider itself hit the usage limit", () => {
    const fallback: ModelSelection = {
      instanceId: ProviderInstanceId.make("antigravity"),
      model: TrimmedNonEmptyString.make("gemini-2.5-pro"),
    };
    const thread = {
      ...failedThread(0, -HOUR_MS),
      providerInstanceId: fallback.instanceId,
      usageLimitResetAt: null,
    };
    assert.isNull(limitRecoveryCommand(thread, false, nowMs, false, true, fallback));
  });
});

const makeProvider = (input: {
  readonly id: string;
  readonly driver: string;
  readonly model: string;
  readonly exhausted?: boolean;
}): ServerProvider =>
  ({
    driver: ProviderDriverKind.make(input.driver),
    instanceId: ProviderInstanceId.make(input.id),
    enabled: true,
    installed: true,
    status: "ready",
    models: [
      {
        slug: TrimmedNonEmptyString.make(input.model),
        name: TrimmedNonEmptyString.make(input.model),
        isCustom: false,
        isDefault: true,
        capabilities: null,
      },
    ],
    ...(input.exhausted
      ? {
          usageLimits: {
            checkedAt: "2026-10-19T12:00:00.000Z",
            windows: [
              {
                id: "session",
                kind: "session",
                label: "Session",
                usedPercent: 100,
                resetsAt: "2026-10-19T13:00:00.000Z",
              },
            ],
          },
        }
      : {}),
  }) as unknown as ServerProvider;

describe("selectAutoFallbackModel", () => {
  it("skips exhausted or cooling-down providers and picks next ready provider", () => {
    const providers = [
      makeProvider({ id: "claudeAgent", driver: "claudeAgent", model: "claude-opus" }),
      makeProvider({
        id: "antigravity",
        driver: "antigravity",
        model: "gemini-2.5-pro",
        exhausted: true,
      }),
      makeProvider({ id: "opencode", driver: "opencode", model: "ollama/qwen3:8b" }),
    ];
    const cooldowns = new Map<ProviderInstanceId, number>([
      [ProviderInstanceId.make("claudeAgent"), nowMs + HOUR_MS],
    ]);
    const picked = selectAutoFallbackModel({
      currentInstanceId: ProviderInstanceId.make("claudeAgent"),
      providers,
      cooldownUntilByInstance: cooldowns,
      preferredFallback: null,
      nowMs,
    });
    assert.deepEqual(picked, {
      instanceId: ProviderInstanceId.make("opencode"),
      model: TrimmedNonEmptyString.make("ollama/qwen3:8b"),
    });
  });

  it("re-enables a provider once its cooldown reset time passes", () => {
    const providers = [
      makeProvider({ id: "claudeAgent", driver: "claudeAgent", model: "claude-opus" }),
      makeProvider({ id: "opencode", driver: "opencode", model: "ollama/qwen3:8b" }),
    ];
    const cooldowns = new Map<ProviderInstanceId, number>([
      [ProviderInstanceId.make("claudeAgent"), nowMs - 1000],
    ]);
    const picked = selectAutoFallbackModel({
      currentInstanceId: ProviderInstanceId.make("opencode"),
      providers,
      cooldownUntilByInstance: cooldowns,
      preferredFallback: null,
      nowMs,
    });
    assert.deepEqual(picked, {
      instanceId: ProviderInstanceId.make("claudeAgent"),
      model: TrimmedNonEmptyString.make("claude-opus"),
    });
  });
});
