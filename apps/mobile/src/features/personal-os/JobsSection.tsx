/** Job search: answer its questions, check what it prepared, then apply yourself in one tap. */
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useState } from "react";
import { Linking, View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { CareerInterview, type Interview } from "./CareerInterview";
import { type Call, useData } from "./personalOs";
import { Segments } from "./Segments";
import { Card } from "./TodaySection";

interface JobsData {
  readonly question: string | null;
  readonly cvReady: boolean;
  readonly answers: ReadonlyArray<{ readonly question: string; readonly answer: string }>;
  readonly cv: string;
  readonly interviews: ReadonlyArray<Interview>;
  readonly scanning: boolean;
  readonly hasUpload: boolean;
  readonly sources: ReadonlyArray<{
    readonly name: string;
    readonly ok: boolean;
    readonly found: number;
  }>;
  readonly searchLinks: ReadonlyArray<{ readonly label: string; readonly url: string }>;
  readonly jobs: ReadonlyArray<{
    readonly id: string;
    readonly source?: string;
    readonly title: string;
    readonly company: string;
    readonly location: string;
    readonly url: string;
    readonly description: string;
    readonly status: string;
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
  call,
}: {
  readonly call: Call;
  readonly job: Job;
  readonly busy: string | null;
  readonly act: Act;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [tailoring, setTailoring] = useState(false);
  const tailor = async () => {
    setTailoring(true);
    const result = await call<{ text: string }>("jobs/tailor", { id: job.id });
    setTailoring(false);
    setDraft(result?.text ?? "Uyarlanamadı. Önce CV'ni ekle, sonra tekrar dene.");
  };
  // The desktop app tracks later stages too; all of them count as applied here.
  const applied = job.status !== "new" && job.status !== "saved" && job.status !== "preparing";
  return (
    <View className="gap-3 rounded-2xl bg-card p-4">
      <View className="flex-row items-start gap-3">
        <View className="min-w-0 flex-1 gap-1">
          <Text className="text-base font-semibold">{job.title}</Text>
          <Text className="text-xs text-foreground-muted">
            {[job.company, job.location, job.source].filter(Boolean).join(" · ")}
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
          <Button
            size="compact"
            label="CV'mi bu ilana uyarla"
            loading={tailoring}
            disabled={tailoring}
            onPress={() => void tailor()}
          />
          {draft ? (
            <View className="gap-2 rounded-xl bg-secondary p-3">
              <Text className="text-xs text-foreground-muted">
                Taslak. Kontrol et; onaylamadan CV'n değişmez.
              </Text>
              <Text selectable className="text-sm">
                {draft}
              </Text>
              <Button
                size="compact"
                label="Kopyala"
                onPress={() => void Clipboard.setStringAsync(draft)}
              />
              <Button
                size="compact"
                tone="text"
                label="Onayla, CV'm olsun"
                disabled={draft.startsWith("Uyarlanamadı")}
                onPress={() =>
                  void act(job.id, "cv/save", { text: draft.slice(0, 12_000) }).then(
                    (saved) => saved && setDraft(null),
                  )
                }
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
  const [cvText, setCvText] = useState("");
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

  const upload = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: [
        "application/pdf",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "text/plain",
      ],
      copyToCacheDirectory: true,
    });
    const asset = picked.assets?.[0];
    if (!asset) return;
    if ((asset.size ?? 0) > 5 * 1024 * 1024) {
      setMessage("Dosya 5 MB'den büyük.");
      return;
    }
    const done = await act("upload", "upload", {
      name: asset.name,
      data: await new File(asset.uri).base64(),
    });
    if (!done) setMessage("Bu dosyada okunacak yazı yok. CV yazını aşağıdaki kutuya yapıştır.");
  };
  const uploadButton = (
    <Button
      size="compact"
      tone="primary"
      label={data.hasUpload ? "Başka CV yükle" : "CV yükle (PDF, Word)"}
      loading={busy === "upload"}
      disabled={busy !== null}
      onPress={() => void upload()}
    />
  );

  const early = new Set(["new", "saved", "preparing"]);
  const fresh = data.jobs.filter((job) => early.has(job.status));
  const applied = data.jobs.filter((job) => !early.has(job.status));
  const shown = tab === "applied" ? applied : fresh;

  return (
    <>
      {message ? <Text className="text-sm text-danger-foreground">{message}</Text> : null}
      {data.hasUpload ? null : (
        <Card title="Hazır CV'n varsa">
          <Text className="text-sm text-foreground-muted">
            Yükle, sorular kendiliğinden dolsun.
          </Text>
          {uploadButton}
          <Text className="text-xs text-foreground-muted">
            Dosya okunmuyorsa yazısını buraya yapıştır.
          </Text>
          <TextInput
            accessibilityLabel="CV yazısı"
            multiline
            value={cvText}
            onChangeText={setCvText}
          />
          <Button
            size="compact"
            label="Bunu CV'm yap"
            disabled={cvText.trim().length < 40 || busy !== null}
            onPress={() =>
              void act("upload", "upload/text", { text: cvText.slice(0, 12_000) }).then(
                (saved) => saved && setCvText(""),
              )
            }
          />
        </Card>
      )}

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
          ["interview", "Mülakat"],
        ]}
      />

      {tab === "interview" ? (
        <CareerInterview
          call={call}
          interviews={data.interviews}
          jobs={data.jobs}
          reload={jobs.reload}
        />
      ) : tab === "cv" ? (
        <>
          <Card title="CV'n">
            {data.hasUpload ? (
              <>
                {uploadButton}
                <Button
                  size="compact"
                  tone="text"
                  label="Yüklediğimi sil"
                  onPress={() => void act("cv", "upload/remove", {})}
                />
              </>
            ) : null}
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
          {tab === "jobs" && data.searchLinks.length === 0 ? (
            <Text className="text-sm text-foreground-muted">
              Arama için önce ne iş aradığını söyle: soruları sırayla cevapla ya da CV yükle.
            </Text>
          ) : null}
          {tab === "jobs" ? (
            <Button
              fullWidth
              label={data.scanning ? "Aranıyor…" : "Şimdi ara"}
              disabled={data.scanning || busy !== null || data.searchLinks.length === 0}
              onPress={() => void act("scan", "scan", {})}
            />
          ) : null}
          {tab === "jobs" && data.sources.length > 0 ? (
            <Text className="text-xs text-foreground-muted">
              Son arama ·{" "}
              {data.sources
                .map((source) => `${source.name}: ${source.ok ? source.found : "ulaşılamadı"}`)
                .join(" · ")}
            </Text>
          ) : null}
          {tab === "jobs" && data.searchLinks.length > 0 ? (
            <Card title="Türkiye siteleri">
              <Text className="text-xs text-foreground-muted">
                Aç, beğendiğin ilanı aşağıdan ekle.
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {data.searchLinks.map((link) => (
                  <Button
                    key={link.label}
                    size="compact"
                    label={link.label}
                    onPress={() => void Linking.openURL(link.url)}
                  />
                ))}
              </View>
            </Card>
          ) : null}
          {shown.map((job) => (
            <JobCard key={job.id} job={job} busy={busy} act={act} call={call} />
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
