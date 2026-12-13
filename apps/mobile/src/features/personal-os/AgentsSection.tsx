/** The computer's Ajanlar page: say what you want, check the draft, then it starts working. */
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  type EnvironmentId,
  MessageId,
  type ModelSelection,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { uuidv4 } from "../../lib/uuid";
import { useProjects, waitForProject } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { type Call, useData } from "./personalOs";
import { Card } from "./TodaySection";

interface Agents {
  readonly agents: ReadonlyArray<{
    readonly name: string;
    readonly version: number;
    readonly instructions: string;
  }>;
}

interface Prepared {
  readonly draft: {
    readonly name: string;
    readonly summary: string;
    readonly instructions: string;
    readonly task: string;
    readonly dailyAt: string;
    readonly modelSelection: ModelSelection;
  };
  readonly chatWorkspaceRoot: string;
}

const DAILY_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const normalize = (value: string) => value.replaceAll("\\", "/").replace(/\/$/, "").toLowerCase();

export function AgentsSection({
  call,
  environmentId,
}: {
  readonly call: Call;
  readonly environmentId: EnvironmentId;
}) {
  const agents = useData<Agents>(call, "agents");
  const projects = useProjects();
  const createProject = useAtomCommand(projectEnvironment.create, { reportFailure: false });
  const startTurn = useAtomCommand(threadEnvironment.startTurn, { reportFailure: false });
  const saveTask = useAtomCommand(serverEnvironment.upsertScheduledTask, { reportFailure: false });
  const [request, setRequest] = useState("");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [dailyAt, setDailyAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const prepare = async () => {
    setBusy(true);
    setMessage("");
    const next = await call<Prepared>("agents/draft", { request: request.trim() });
    setBusy(false);
    if (!next) return setMessage("Ajan hazırlanamadı. Bilgisayarda Claude veya Codex açık olmalı.");
    setPrepared(next);
    setDailyAt(DAILY_TIME.test(next.draft.dailyAt) ? next.draft.dailyAt : "");
  };

  const ensureProject = async (workspaceRoot: string) => {
    const existing = projects.find(
      (project) =>
        project.environmentId === environmentId &&
        normalize(project.workspaceRoot) === normalize(workspaceRoot),
    );
    if (existing) return existing.id;
    const projectId = ProjectId.make(uuidv4());
    const result = await createProject({
      environmentId,
      input: {
        projectId,
        title: "Ajanlar",
        workspaceRoot,
        createWorkspaceRootIfMissing: true,
        defaultModelSelection: null,
      },
    });
    if (result._tag === "Failure") return null;
    await waitForProject(scopeProjectRef(environmentId, projectId));
    return projectId;
  };

  const start = async ({ draft, chatWorkspaceRoot }: Prepared) => {
    setBusy(true);
    setMessage("");
    const fail = (text: string) => {
      setBusy(false);
      setMessage(text);
    };
    const saved = await call("agents", {
      name: draft.name,
      allowedToolkits: ["memory", "personalOs"],
      memoryScope: `agent:${draft.name}`,
      preferredModels: [draft.modelSelection.model],
      untrustedContentOnly: false,
      instructions: draft.instructions,
    });
    if (!saved) return fail("Ajan kaydedilemedi.");
    await agents.reload();
    const projectId = await ensureProject(chatWorkspaceRoot);
    if (projectId === null) return fail("Ajan kaydedildi ama başlatılamadı.");

    const threadId = ThreadId.make(uuidv4());
    const createdAt = new Date().toISOString();
    // The agent works alone in its own folder; commands still ask first.
    const runtimeMode = "auto-accept-edits";
    const text = `${draft.instructions}\n\n## Görev\n\n${draft.task}`;
    const turn = await startTurn({
      environmentId,
      input: {
        threadId,
        message: { messageId: MessageId.make(uuidv4()), role: "user", text, attachments: [] },
        modelSelection: draft.modelSelection,
        titleSeed: draft.summary,
        runtimeMode,
        interactionMode: "default",
        bootstrap: {
          createThread: {
            projectId,
            title: draft.name,
            modelSelection: draft.modelSelection,
            runtimeMode,
            interactionMode: "default",
            branch: null,
            worktreePath: null,
            createdAt,
          },
        },
        createdAt,
      },
    });
    if (turn._tag === "Failure") return fail("Ajan kaydedildi ama başlatılamadı.");
    let done = "Ajan başladı. Sohbetlerde “Ajanlar” projesinin altında.";
    if (dailyAt !== "") {
      const scheduled = await saveTask({
        environmentId,
        input: {
          title: draft.name,
          prompt: text,
          enabled: true,
          schedule: { type: "fixed_time", timeOfDay: dailyAt },
          projectId,
          threadId,
          threadMode: "fresh_session",
          workspaceStrategy: { type: "root" },
          modelSelection: draft.modelSelection,
          runtimeMode,
          interactionMode: "default",
        },
      });
      if (scheduled._tag === "Failure") done = "Ajan başladı ama günlük tekrar kurulamadı.";
    }
    setPrepared(null);
    setRequest("");
    fail(done);
  };

  const validTime = dailyAt === "" || DAILY_TIME.test(dailyAt);

  return (
    <>
      <Card title="Ne yapılsın?">
        <TextInput
          accessibilityLabel="İsteğin"
          multiline
          placeholder="Aklındaki gibi yaz: bu haftanın yapay zekâ haberlerini özetle…"
          value={request}
          onChangeText={setRequest}
        />
        {prepared === null ? (
          <Button
            tone="primary"
            label="Hazırla"
            loading={busy}
            disabled={request.trim().length < 3}
            onPress={() => void prepare()}
          />
        ) : (
          <>
            <Text className="text-sm font-semibold">{prepared.draft.summary} Doğru mu?</Text>
            <Text className="text-xs text-foreground-muted">
              {prepared.draft.instructions}
              {"\n\n"}Görev: {prepared.draft.task}
            </Text>
            <TextInput
              accessibilityLabel="Her gün tekrar saati"
              placeholder="Her gün tekrarla: 08:00 (boşsa bir kez)"
              value={dailyAt}
              onChangeText={setDailyAt}
            />
            <Button
              tone="primary"
              label="Evet, başlat"
              loading={busy}
              disabled={!validTime}
              onPress={() => void start(prepared)}
            />
            <Button label="Vazgeç" disabled={busy} onPress={() => setPrepared(null)} />
          </>
        )}
        {message ? <Text className="text-sm text-foreground-muted">{message}</Text> : null}
      </Card>

      <Card title={`Kayıtlı ajanlar (${agents.data?.agents.length ?? 0})`}>
        {agents.failed ? <Text className="text-sm">Ajanlar alınamadı.</Text> : null}
        {agents.data?.agents.map((agent) => (
          <View key={agent.name} className="gap-1 py-1">
            <Text className="text-sm font-semibold">
              {agent.name} · v{agent.version}
            </Text>
            <Text className="text-xs text-foreground-muted" numberOfLines={3}>
              {agent.instructions}
            </Text>
            {agent.version > 1 ? (
              <Button
                size="compact"
                label="Önceki sürüme dön"
                onPress={() =>
                  void call("agents/rollback", {
                    name: agent.name,
                    version: agent.version - 1,
                  }).then(agents.reload)
                }
              />
            ) : null}
          </View>
        ))}
      </Card>
    </>
  );
}
