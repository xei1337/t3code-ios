/** Job search: answer its questions, check what it prepared, then apply yourself in one tap. */
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Linking, View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, useData } from "./personalOs";
import { Segments } from "./Segments";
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

type Job = JobsData["jobs"][number];
type Act = (key: string, path: string, body: unknown) => Promise<boolean>;

function JobCard({
  job,
  busy,
  act,
}: {
  readonly job: Job;
  readonly busy: string | null;
  readonly act: Act;
}) {
  const [open, setOpen] = useState(false);
  const applied = job.status === "applied";
  return (
    <View className="gap-3 rounded-2xl bg-card p-4">
      <View className="flex-row items-start gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-base font-semibold">{job.title}</Text>
          <Text className="text-xs text-foreground-muted">
            {[job.company, job.location].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {job.score === null ? null : (
          <View className="rounded-full bg-secondary px-3 py-1">
            <Text className="text-xs font-semibold">%{job.score} uyum</Text>
          </View>
        )}
      </View>
      {job.reason ? <Text className="text-sm text-foreground-muted">{job.reason}</Text> : null}

      <View className="flex-row flex-wrap gap-2">
        {job.url ? (
          <Button
            size="compact"
            tone="primary"
            label="İlanı aç"
            onPress={() => void Linking.openURL(job.url)}
          />
        ) : null}
        <Button
          size="compact"
          label={applied ? "Başvurmadım" : "Başvurdum"}
          onPress={() =>
            void act(job.id, "status", { id: job.id, status: applied ? "new" : "applied" })
          }
        />
        <Button size="compact" label={open ? "Kapat" : "Ayrıntı"} onPress={() => setOpen(!open)} />
      </View>

      {open ? (
        <View className="gap-3">
          <Button
            size="compact"
            label={job.letter ? "Ön yazıyı yeniden hazırla" : "Ön yazı hazırla"}
            loading={busy === job.id}
            onPress={() => void act(job.id, "prepare", { id: job.id })}
          />
          {job.letter ? (
            <View className="gap-2 rounded-xl bg-secondary p-3">
              <Text selectable className="text-sm">
                {job.letter}
              </Text>
              <Button
                size="compact"
                tone="text"
                label="Ön yazıyı kopyala"
                onPress={() => void Clipboard.setStringAsync(job.letter)}
              />
            </View>
          ) : null}
          <Text className="text-xs text-foreground-muted">{job.description}</Text>
          <Button
            size="compact"
            tone="text"
            label="İlgilenmiyorum"
            onPress={() => void act(job.id, "status", { id: job.id, status: "hidden" })}
          />
        </View>
      ) : null}
    </View>
  );
}

export function JobsSection({ call }: { readonly call: Call }) {
  const jobs = useData<JobsData>(call, "jobs");
  const [tab, setTab] = useState("jobs");
  const [answer, setAnswer] = useState("");
  const [pasted, setPasted] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const act: Act = async (key, path, body) => {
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

  const fresh = data.jobs.filter((job) => job.status === "new");
  const applied = data.jobs.filter((job) => job.status === "applied");
  const shown = tab === "applied" ? applied : fresh;

  return (
    <>
      {message ? <Text className="text-sm text-danger-foreground">{message}</Text> : null}
      {data.question ? (
        <Card title={`Seni tanıyalım · soru ${data.answers.length + 1}`}>
          <Text className="text-base font-semibold">{data.question}</Text>
          <TextInput
            accessibilityLabel="Cevabın"
            multiline
            value={answer}
            onChangeText={setAnswer}
          />
          <Button
            tone="primary"
            label="Kaydet ve devam"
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

      <Segments
        value={tab}
        onChange={setTab}
        options={[
          ["jobs", `İlanlar (${fresh.length})`],
          ["applied", `Başvurular (${applied.length})`],
          ["cv", "CV"],
        ]}
      />

      {tab === "cv" ? (
        <>
          <Card title="CV'n">
            <Button
              size="compact"
              tone="primary"
              label={data.cv ? "Yenile" : "CV'yi oluştur"}
              loading={busy === "cv"}
              disabled={!data.cvReady}
              onPress={() => void act("cv", "cv", {})}
            />
            {data.cv ? (
              <>
                <Text selectable className="text-sm">
                  {data.cv}
                </Text>
                <Button
                  size="compact"
                  label="Kopyala"
                  onPress={() => void Clipboard.setStringAsync(data.cv)}
                />
              </>
            ) : (
              <Text className="text-sm text-foreground-muted">
                {data.cvReady ? "Henüz oluşturulmadı." : "Önce soruları cevapla."}
              </Text>
            )}
          </Card>
          {data.answers.map((entry) => (
            <View key={entry.question} className="gap-1 rounded-2xl bg-card p-4">
              <Text className="text-xs text-foreground-muted">{entry.question}</Text>
              <Text className="text-sm">{entry.answer}</Text>
              <Button
                size="compact"
                tone="text"
                label="Değiştir"
                onPress={() => {
                  setAnswer(entry.answer);
                  void act("answer", "answer", { question: entry.question, answer: "" });
                }}
              />
            </View>
          ))}
        </>
      ) : (
        <>
          {tab === "jobs" ? (
            <Button
              fullWidth
              label={data.scanning ? "Aranıyor…" : "Şimdi ara"}
              disabled={data.scanning || busy !== null}
              onPress={() => void act("scan", "scan", {})}
            />
          ) : null}
          {shown.map((job) => (
            <JobCard key={job.id} job={job} busy={busy} act={act} />
          ))}
          {shown.length === 0 ? (
            <Text className="py-4 text-center text-sm text-foreground-muted">
              {tab === "applied"
                ? "Henüz başvuru işaretlemedin."
                : data.cvReady
                  ? "Henüz ilan yok."
                  : "Soruları cevapladıkça ilan aramaya başlar."}
            </Text>
          ) : null}
        </>
      )}

      {tab === "jobs" ? (
        adding ? (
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
              tone="primary"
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
        ) : (
          <Button tone="text" label="Başka yerdeki ilanı ekle" onPress={() => setAdding(true)} />
        )
      ) : null}
    </>
  );
}
