import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, useData } from "./personalOs";
import { Segments } from "./Segments";
import { Card } from "./TodaySection";

interface Messages {
  readonly messages: ReadonlyArray<{
    readonly id: number;
    readonly role: "student" | "tutor";
    readonly text: string;
  }>;
}

const MODES = [
  ["teach", "Öğret"],
  ["solve", "Soru çöz"],
  ["exam", "Sınav yap"],
  ["level", "Seviye"],
] as const;

/** The same talk the desktop shows: both read it from the computer. */
export function AcademyTutor({
  call,
  exam,
  topic,
}: {
  readonly call: Call;
  readonly exam: string;
  readonly topic: string;
}) {
  const talk = useData<Messages>(
    call,
    `academy/messages?exam=${encodeURIComponent(exam)}&topic=${encodeURIComponent(topic)}`,
  );
  const [mode, setMode] = useState<string>("teach");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");

  const send = async (message: string) => {
    setSending(true);
    setProblem("");
    const saved = await call("academy/tutor", { exam, topic, mode, text: message });
    if (saved === null) setProblem("Öğretmen cevap veremedi.");
    else setText("");
    await talk.reload();
    setSending(false);
  };

  return (
    <Card title={`Öğretmen · ${topic}`}>
      <Segments value={mode} onChange={setMode} options={MODES} />
      {talk.data?.messages.slice(-12).map((message) => (
        <View
          key={message.id}
          className={
            message.role === "student"
              ? "ml-8 rounded-xl bg-secondary p-3"
              : "mr-4 rounded-xl border border-border p-3"
          }
        >
          <Text selectable className="text-sm">
            {message.text}
          </Text>
        </View>
      ))}
      {problem ? <Text className="text-sm text-danger-foreground">{problem}</Text> : null}
      <TextInput accessibilityLabel="Mesajın" multiline value={text} onChangeText={setText} />
      <Button
        tone="primary"
        label={talk.data?.messages.length ? "Gönder" : "Başla"}
        loading={sending}
        disabled={sending}
        onPress={() => void send(text.trim() || "Başlayalım.")}
      />
    </Card>
  );
}
