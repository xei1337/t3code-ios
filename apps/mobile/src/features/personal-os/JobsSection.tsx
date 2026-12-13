/** Job search: answer its questions, check what it prepared, then apply yourself in one tap. */
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Linking, View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, useData } from "./personalOs";
import { Card } from "./TodaySection";

interface JobsData {
  readonly question: string | null;
  readonly cvReady: boolean;
  readonly answers: ReadonlyArray<{ readonly question: string; readonly answer: string }>;
  readonly cv: string;
  readonly scanning: boolean;
  readonly jobs: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly company: string;
    readonly location: string;
    readonly url: string;
    readonly description: string;
    readonly status: "new" | "applied";
    readonly score: number | null;
    readonly reason: string;
    readonly letter: string;
  }>;
}

export function JobsSection({ call }: { readonly call: Call }) {
  const jobs = useData<JobsData>(call, "jobs");
  const [answer, setAnswer] = useState("");
  const [pasted, setPasted] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const act = async (key: string, path: string, body: unknown) => {
    setBusy(key);
    setMessage("");
    const done = await call(`jobs/${path}`, body);
    await jobs.reload();
    setBusy(null);
    if (done === null) setMessage("Olmadı, tekrar dene.");
    return done !== null;
  };

  const data = jobs.data;
  if (!data) {
    return (
      <Text className="text-sm text-foreground-muted">
        {jobs.failed ? "Bilgisayardan veri alınamadı." : "Yükleniyor…"}
      </Text>
    );
  }

  return (
    <>
      {data.question ? (
        <Card title="Sana bir sorum var">
          <Text className="text-base">{data.question}</Text>
          <TextInput accessibilityLabel="Cevabın" multiline value={answer} onChangeText={setAnswer} />
          <Button
            tone="primary"
            label="Kaydet"
            loading={busy === "answer"}
            disabled={answer.trim() === ""}
            onPress={() =>
              void act("answer", "answer", { question: data.question, answer }).then(
                (saved) => saved && setAnswer(""),
              )
            }
          />
        </Card>
      ) : null}

      <Card title="İlanlar">
        <Button
          size="compact"
          label={data.scanning ? "Aranıyor…" : "Şimdi ara"}
          disabled={data.scanning || busy !== null}
          onPress={() => void act("scan", "scan", {})}
        />
        {data.jobs.map((job) => (
          <View key={job.id} className="gap-2 py-2">
            <Text className="text-sm font-semibold">
              {job.score === null ? "" : `%${job.score} · `}
              {job.title}
            </Text>
            <Text className="text-xs text-foreground-muted">
              {[job.company, job.location, job.status === "applied" ? "Başvuruldu" : ""]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {job.reason ? <Text className="text-sm">{job.reason}</Text> : null}
            {open === job.id ? (
              <>
                <Text className="text-xs text-foreground-muted">{job.description}</Text>
                {job.letter ? <Text className="text-sm">{job.letter}</Text> : null}
                <Button
                  size="compact"
                  label={job.letter ? "Yeniden hazırla" : "Başvuruyu hazırla"}
                  loading={busy === job.id}
                  onPress={() => void act(job.id, "prepare", { id: job.id })}
                />
                {job.letter ? (
                  <Button
                    size="compact"
                    label="Ön yazıyı kopyala"
                    onPress={() => void Clipboard.setStringAsync(job.letter)}
                  />
                ) : null}
                {job.url ? (
                  <Button
                    size="compact"
                    tone="primary"
                    label="İlanı aç ve başvur"
                    onPress={() => void Linking.openURL(job.url)}
                  />
                ) : null}
                <Button
                  size="compact"
                  label={job.status === "applied" ? "Başvurmadım" : "Başvurdum"}
                  onPress={() =>
                    void act(job.id, "status", {
                      id: job.id,
                      status: job.status === "applied" ? "new" : "applied",
                    })
                  }
                />
                <Button
                  size="compact"
                  label="İlgilenmiyorum"
                  onPress={() => void act(job.id, "status", { id: job.id, status: "hidden" })}
                />
              </>
            ) : null}
            <Button
              size="compact"
              label={open === job.id ? "Kapat" : "Bak"}
              onPress={() => setOpen(open === job.id ? null : job.id)}
            />
          </View>
        ))}
        {data.jobs.length === 0 ? (
          <Text className="text-sm text-foreground-muted">
            {data.cvReady ? "Henüz ilan yok." : "Önce soruları cevapla, sonra aramaya başlar."}
          </Text>
        ) : null}
      </Card>

      <Card title="Başka yerde gördüğün ilan">
        <TextInput
          accessibilityLabel="İlan metni"
          multiline
          placeholder="İlanın yazısını (varsa linkiyle) buraya yapıştır"
          value={pasted}
          onChangeText={setPasted}
        />
        <Button
          size="compact"
          label="Ekle ve hazırla"
          loading={busy === "add"}
          disabled={pasted.trim().length < 20}
          onPress={() =>
            void act("add", "add", { text: pasted.slice(0, 6000) }).then(
              (added) => added && setPasted(""),
            )
          }
        />
      </Card>

      <Card title="CV'n">
        <Button
          size="compact"
          label={data.cv ? "CV'yi yenile" : "CV'yi oluştur"}
          loading={busy === "cv"}
          disabled={!data.cvReady}
          onPress={() => void act("cv", "cv", {})}
        />
        {data.cv ? (
          <>
            <Text className="text-sm">{data.cv}</Text>
            <Button
              size="compact"
              label="CV'yi kopyala"
              onPress={() => void Clipboard.setStringAsync(data.cv)}
            />
          </>
        ) : null}
        {data.answers.map((entry) => (
          <View key={entry.question} className="gap-1 py-1">
            <Text className="text-xs text-foreground-muted">{entry.question}</Text>
            <Text className="text-sm">{entry.answer}</Text>
            <Button
              size="compact"
              label="Değiştir"
              onPress={() => {
                setAnswer(entry.answer);
                void act("answer", "answer", { question: entry.question, answer: "" });
              }}
            />
          </View>
        ))}
      </Card>
      {message ? <Text className="text-sm text-foreground-muted">{message}</Text> : null}
    </>
  );
}
