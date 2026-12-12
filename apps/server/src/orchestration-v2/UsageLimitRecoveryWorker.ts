import {
  CommandId,
  MessageId,
  type ModelSelection,
  type OrchestrationV2Command,
  type ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import type { OrchestrationV2DomainEvent } from "@t3tools/contracts";
import * as DueHint from "../scheduling/DueHint.ts";
import * as ProviderRegistry from "../provider/ProviderRegistry.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettings from "../serverSettings.ts";
import * as ProjectionStore from "./ProjectionStore.ts";
import * as Orchestrator from "./Orchestrator.ts";
import * as ThreadManagement from "./ThreadManagementService.ts";
import { routineSpan } from "@t3tools/shared/observability";

export const MAX_OVERDUE_ARM_MS = 24 * 60 * 60 * 1000;
const UNKNOWN_RESET_COOLDOWN_MS = 15 * 60 * 1000;
const DRIVER_PRIORITY: ReadonlyArray<string> = [
  "claudeAgent",
  "antigravity",
  "codex",
  "cursor",
  "grok",
  "opencode",
  "pi",
  "kiro",
  "muse",
  "fx",
];

function driverRank(driver: string): number {
  const index = DRIVER_PRIORITY.indexOf(driver);
  return index === -1 ? DRIVER_PRIORITY.length : index;
}

function isProviderUsageExhausted(provider: ServerProvider, nowMs: number): boolean {
  const limits = provider.usageLimits;
  if (!limits || limits.unavailable) return false;
  return limits.windows.some(
    (window) =>
      window.usedPercent >= 100 &&
      (window.resetsAt === undefined || Date.parse(window.resetsAt) > nowMs),
  );
}

export function selectAutoFallbackModel(input: {
  readonly currentInstanceId: ProviderInstanceId;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly cooldownUntilByInstance: ReadonlyMap<ProviderInstanceId, number>;
  readonly preferredFallback: ModelSelection | null;
  readonly nowMs: number;
}): ModelSelection | null {
  const isCoolingDown = (instanceId: ProviderInstanceId) =>
    (input.cooldownUntilByInstance.get(instanceId) ?? 0) > input.nowMs;

  if (
    input.preferredFallback !== null &&
    input.preferredFallback.instanceId !== input.currentInstanceId &&
    !isCoolingDown(input.preferredFallback.instanceId)
  ) {
    if (input.providers.length === 0) return input.preferredFallback;
    const preferredProvider = input.providers.find(
      (candidate) => candidate.instanceId === input.preferredFallback?.instanceId,
    );
    if (
      preferredProvider &&
      preferredProvider.enabled &&
      preferredProvider.installed &&
      preferredProvider.status === "ready" &&
      !isProviderUsageExhausted(preferredProvider, input.nowMs)
    ) {
      return input.preferredFallback;
    }
  }

  const readyCandidates = input.providers
    .filter(
      (provider) =>
        provider.instanceId !== input.currentInstanceId &&
        provider.enabled &&
        provider.installed &&
        provider.status === "ready" &&
        !isCoolingDown(provider.instanceId) &&
        !isProviderUsageExhausted(provider, input.nowMs) &&
        provider.models.length > 0,
    )
    .toSorted((left, right) => driverRank(left.driver) - driverRank(right.driver));

  for (const provider of readyCandidates) {
    const model =
      provider.models.find((candidate) => candidate.isDefault && !candidate.isLegacy) ??
      provider.models.find((candidate) => !candidate.isLegacy) ??
      provider.models[0];
    if (model) {
      return { instanceId: provider.instanceId, model: model.slug };
    }
  }
  return null;
}

export function limitRecoveryCommand(
  thread: ProjectionStore.ProjectionLimitRecoveryCandidate,
  autoResume: boolean,
  nowMs: number,
  snooze = false,
  autoSwitch = false,
  fallbackModelSelection: ModelSelection | null = null,
): OrchestrationV2Command | null {
  if (
    thread.status !== "failed" ||
    thread.lastErrorClass !== "usage_limit" ||
    !thread.latestRunId ||
    thread.archivedAt !== null ||
    thread.settledOverride === "settled" ||
    thread.pendingRuntimeRequest !== null
  )
    return null;
  if (
    autoSwitch &&
    fallbackModelSelection !== null &&
    thread.providerInstanceId !== fallbackModelSelection.instanceId
  ) {
    const fallbackIdentity = `${thread.id}:${thread.latestRunId}`;
    return {
      type: "message.dispatch",
      commandId: CommandId.make(`limit-fallback:${fallbackIdentity}`),
      messageId: MessageId.make(`limit-fallback:${fallbackIdentity}`),
      threadId: thread.id,
      modelSelection: fallbackModelSelection,
      text: "The previous provider hit its usage limit. Continue where you left off.",
      attachments: [],
      dispatchMode: { type: "start_immediately" },
      createdBy: "agent",
      creationSource: "server",
    };
  }
  if (!thread.usageLimitResetAt) return null;
  const resetMs = Date.parse(thread.usageLimitResetAt);
  // An already-expired window reported with a fresh failure cannot start a retry loop.
  if (
    !Number.isFinite(resetMs) ||
    resetMs <= DateTime.toEpochMillis(thread.latestRunCompletedAt ?? thread.updatedAt)
  )
    return null;
  const identity = `${thread.id}:${thread.latestRunId}:${resetMs}`;
  const recovery = thread.limitRecovery;
  if (recovery?.runId !== thread.latestRunId || recovery.resetAt !== thread.usageLimitResetAt) {
    if (nowMs - resetMs > MAX_OVERDUE_ARM_MS) return null;
    if (!autoResume && (!snooze || resetMs <= nowMs)) return null;
    return {
      type: "thread.metadata.update",
      commandId: CommandId.make(`limit-arm:${identity}`),
      threadId: thread.id,
      limitRecovery: {
        runId: thread.latestRunId,
        resetAt: thread.usageLimitResetAt,
        autoResume,
        snooze: snooze && resetMs > nowMs,
      },
    };
  }
  if (
    !recovery.autoResume ||
    resetMs > nowMs ||
    (thread.snoozedUntil != null && DateTime.toEpochMillis(thread.snoozedUntil) > nowMs)
  )
    return null;
  const deliveryIdentity = `${identity}:${recovery.requestId ?? "legacy"}`;
  return {
    type: "message.dispatch",
    commandId: CommandId.make(`limit-resume:${deliveryIdentity}`),
    messageId: MessageId.make(`limit-resume:${deliveryIdentity}`),
    threadId: thread.id,
    usageLimitContinuationOfRunId: thread.latestRunId,
    ...(recovery.requestId === undefined
      ? {}
      : { usageLimitRecoveryRequestId: recovery.requestId }),
    text: "Continue where you left off.",
    attachments: [],
    dispatchMode: { type: "start_immediately" },
    createdBy: "agent",
    creationSource: "server",
  };
}

// Events that can make a thread a candidate or change its command; streaming items cannot.
const affectsLimitRecovery = (event: OrchestrationV2DomainEvent) =>
  event.type.startsWith("thread.") ||
  event.type === "run.created" ||
  event.type === "run.updated" ||
  event.type === "runtime-request.updated" ||
  event.type.startsWith("provider-session.") ||
  (event.type === "turn-item.updated" && event.payload.type === "error");

const makeSweep = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const orchestrator = yield* Orchestrator.OrchestratorV2;
  const settings = yield* ServerSettings.ServerSettingsService;
  const providerRegistry = yield* Effect.serviceOption(ProviderRegistry.ProviderRegistry);
  const cooldownUntilByInstance = new Map<ProviderInstanceId, number>();
  const due = DueHint.make();
  yield* forkParked(
    Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
      affectsLimitRecovery(event) ? due.invalidate : Effect.void,
    ),
  );
  yield* forkParked(Stream.runForEach(settings.streamChanges, () => due.invalidate));
  return Effect.fn("UsageLimitRecoveryWorker.sweep", { attributes: routineSpan })(function* () {
    const now = yield* DateTime.now;
    const nowMs = DateTime.toEpochMillis(now);
    if (yield* due.isIdle(nowMs)) return;
    const readVersion = yield* due.version;
    const preferences = yield* settings.getSettings;
    const canAutoSwitch = preferences.autoSwitchLimitedThreads;
    const providers = Option.isSome(providerRegistry)
      ? yield* providerRegistry.value.getProviders
      : [];
    const candidates = yield* projections.getLimitRecoveryCandidates({
      now,
      autoResume: preferences.autoResumeLimitedThreads,
      snooze: preferences.snoozeLimitedThreads,
      autoSwitch: canAutoSwitch,
    });
    for (const thread of candidates) {
      const parsedReset = thread.usageLimitResetAt ? Date.parse(thread.usageLimitResetAt) : NaN;
      const cooldownUntil =
        Number.isFinite(parsedReset) && parsedReset > nowMs
          ? parsedReset
          : nowMs + UNKNOWN_RESET_COOLDOWN_MS;
      const previousCooldown = cooldownUntilByInstance.get(thread.providerInstanceId) ?? 0;
      if (cooldownUntil > previousCooldown) {
        cooldownUntilByInstance.set(thread.providerInstanceId, cooldownUntil);
      }
    }
    let acted = false;
    for (const thread of candidates) {
      const resolvedFallback = canAutoSwitch
        ? selectAutoFallbackModel({
            currentInstanceId: thread.providerInstanceId,
            providers,
            cooldownUntilByInstance,
            preferredFallback: preferences.fallbackModelSelection,
            nowMs,
          })
        : null;
      const command = limitRecoveryCommand(
        thread,
        preferences.autoResumeLimitedThreads,
        nowMs,
        preferences.snoozeLimitedThreads,
        canAutoSwitch,
        resolvedFallback,
      );
      if (command === null) continue;
      acted = true;
      yield* Effect.gen(function* () {
        if (command.type === "thread.metadata.update" && command.limitRecovery != null) {
          yield* orchestrator.autoArmLimitRecovery({
            commandId: command.commandId,
            threadId: command.threadId,
            limitRecovery: command.limitRecovery,
          });
        } else {
          yield* threads.dispatch(command);
        }
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("orchestration-v2.limit-recovery.dispatch-failed", {
            threadId: thread.id,
            cause,
          }),
        ),
      );
    }
    // A sweep that acted, or failed to, re-checks on the next tick.
    if (acted) return;
    const wakeAt = yield* projections.getLimitRecoveryWakeAt(now);
    yield* due.record(readVersion, wakeAt ?? Infinity, nowMs);
  });
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const sweep = yield* makeSweep;
    const scheduler = yield* Scheduler.Scheduler;
    yield* scheduler.register("usage-limit-recovery", sweep());
  }),
);
