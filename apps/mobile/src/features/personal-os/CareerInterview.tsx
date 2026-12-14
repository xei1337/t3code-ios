import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import type { Call } from "./personalOs";
import { Segments } from "./Segments";
import { Card } from "./TodaySection";

export interface Interview {
  readonly id: string;
  readonly jobId: string | null;
  readonly kind: string;
  readonly turns: ReadonlyArray<{ readonly role: string; readonly text: string }>;
}

const KINDS = [
  ["İnsan kaynakları", "İK"],
  ["Teknik", "Teknik"],
  ["İngilizce", "İngilizce"],
  ["Davranışsal", "Davranış"],
] as const;

export function CareerInterview({
  call,
  interviews,
  jobs,
  reload,
}: {
  readonly call: Call;
  readonly interviews: ReadonlyArray<Interview>;
  readonly jobs: ReadonlyArray<{ readonly id: string; readonly title: string }>;
  readonly reload: () => Promise<void>;
}) {
  const [kind, setKind] = useState<string>("İnsan kaynakları");
  const [openId, setOpenId] = useState("");
  const [answer, setAnswer] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const current = interviews.find((entry) => entry.id === openId);
  const title = (id: string | null) => jobs.find((job) => job.id === id)?.title ?? "Genel görüşme";

  const send = async (id: string | null, text: string) => {
    setSending(true);
    setProblem("");
    const reply = await call<{ id: string }>("jobs/interview", {
      id,
      jobId: current && id !== null ? current.jobId : null,
      kind: current && id !== null ? current.kind : kind,
      answer: text,
    });
    if (reply === null) setProblem("Görüşmeci cevap veremedi.");
    else {
      setAnswer("");
      setOpenId(reply.id);
    }
    await reload();
    setSending(false);
  };

  return (
    <>
      <Card title="Yeni prova">
        <Segments value={kind} onChange={setKind} options={KINDS} />
        <Button label="Görüşmeyi başlat" loading={sending} onPress={() => void send(null, "")} />
      </Card>
      {problem ? <Text className="text-sm text-danger-foreground">{problem}</Text> : null}
      {current ? (
        <Card title={`${current.kind} · ${title(current.jobId)}`}>
          {current.turns.map((turn) => (
            <View
              key={`${turn.role} ${turn.text}`}
              className={
                turn.role === "me"
                  ? "ml-8 rounded-xl bg-secondary p-3"
                  : "mr-4 rounded-xl border border-border p-3"
              }
            >
              <Text selectable className="text-sm">
                {turn.text}
              </Text>
            </View>
          ))}
          <TextInput
            accessibilityLabel="Cevabın"
            multiline
            value={answer}
            onChangeText={setAnswer}
          />
          <Button
            tone="primary"
            label="Cevapla"
            loading={sending}
            disabled={sending || answer.trim() === ""}
            onPress={() => void send(current.id, answer)}
          />
        </Card>
      ) : null}
      {interviews.map((entry) => (
        <Button
          key={entry.id}
          tone="text"
          label={`${entry.kind} · ${title(entry.jobId)}`}
          onPress={() => setOpenId(entry.id)}
        />
      ))}
    </>
  );
}
