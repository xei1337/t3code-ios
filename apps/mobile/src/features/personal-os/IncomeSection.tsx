/** Money-making helpers: fill a box, run it, use the draft yourself. */
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import * as Sharing from "expo-sharing";
import { useEffect, useEffectEvent, useState } from "react";
import { Linking } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, useData } from "./personalOs";
import { Card } from "./TodaySection";

interface IncomeData {
  readonly tools: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly hint: string;
    readonly daily: boolean;
    readonly input: string;
    readonly running: boolean;
    readonly result: {
      readonly text: string;
      readonly links: ReadonlyArray<{ readonly label: string; readonly url: string }>;
      readonly media?: ReadonlyArray<string>;
    } | null;
  }>;
  readonly followUps: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly due: string;
  }>;
}

/** A made picture or video. Sharing is how it gets saved, watched or posted from the phone. */
function Media({ call, name }: { readonly call: Call; readonly name: string }) {
  // Loaded once: the file is large and never changes.
  const [file, setFile] = useState<{ mime: string; base64: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useEffectEvent(async (wanted: string) => {
    const next = await call<{ mime: string; base64: string }>(`income/media?name=${wanted}`);
    setFile(next);
    setFailed(next === null);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads one file from the computer.
  useEffect(() => {
    const first = setTimeout(() => void load(name), 0);
    return () => clearTimeout(first);
  }, [name]);
  if (!file) {
    return (
      <Text className="text-sm text-foreground-muted">
        {failed ? "Dosya alınamadı." : "Yükleniyor…"}
      </Text>
    );
  }

  const share = async () => {
    const saved = new File(Paths.cache, name);
    saved.write(file.base64, { encoding: "base64" });
    await Sharing.shareAsync(saved.uri);
  };

  return (
    <>
      {name.endsWith(".mp4") ? null : (
        <Image
          accessibilityLabel="Üretilen görsel"
          contentFit="contain"
          source={{ uri: `data:${file.mime};base64,${file.base64}` }}
          style={{ height: 240 }}
        />
      )}
      <Button
        size="compact"
        label={name.endsWith(".mp4") ? "Videoyu aç / kaydet" : "Görseli kaydet / paylaş"}
        onPress={() => void share().catch(() => undefined)}
      />
    </>
  );
}

export function IncomeSection({ call }: { readonly call: Call }) {
  const income = useData<IncomeData>(call, "income");
  const [open, setOpen] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [days, setDays] = useState("3");
  const [message, setMessage] = useState("");

  const act = async (path: string, body: unknown) => {
    setMessage("");
    const done = await call(`income/${path}`, body);
    await income.reload();
    if (done === null) setMessage("Olmadı, tekrar dene.");
    return done !== null;
  };

  const data = income.data;
  const running = data?.tools.some((tool) => tool.running) ?? false;
  const poll = useEffectEvent(() => void income.reload());
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows a run on the computer.
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => poll(), 4000);
    return () => clearInterval(timer);
  }, [running]);

  if (!data) {
    return (
      <Text className="text-sm text-foreground-muted">
        {income.failed ? "Bilgisayardan veri alınamadı." : "Yükleniyor…"}
      </Text>
    );
  }

  return (
    <>
      {message ? <Text className="text-sm">{message}</Text> : null}
      {data.tools.map((tool) => {
        const input = drafts[tool.id] ?? tool.input;
        return (
          <Card key={tool.id} title={tool.title}>
            {open === tool.id ? (
              <>
                <TextInput
                  accessibilityLabel={tool.title}
                  multiline
                  placeholder={tool.hint}
                  value={input}
                  onChangeText={(text) => setDrafts({ ...drafts, [tool.id]: text })}
                />
                <Button
                  tone="primary"
                  label={tool.running ? "Çalışıyor…" : "Çalıştır"}
                  disabled={tool.running || input.trim() === ""}
                  onPress={() => void act("run", { id: tool.id, input })}
                />
                {tool.result ? (
                  <>
                    {tool.result.media?.map((name) => (
                      <Media key={name} call={call} name={name} />
                    ))}
                    <Text selectable className="text-sm">
                      {tool.result.text}
                    </Text>
                    {tool.result.links.map((link) => (
                      <Button
                        key={link.url}
                        size="compact"
                        label={link.label}
                        onPress={() => void Linking.openURL(link.url)}
                      />
                    ))}
                    <Button
                      size="compact"
                      label="Kopyala"
                      onPress={() => void Clipboard.setStringAsync(tool.result!.text)}
                    />
                  </>
                ) : null}
                {tool.input ? (
                  <Button
                    size="compact"
                    label={tool.daily ? "Durdur ve temizle" : "Temizle"}
                    onPress={() => {
                      const { [tool.id]: _cleared, ...rest } = drafts;
                      setDrafts(rest);
                      void act("clear", { id: tool.id });
                    }}
                  />
                ) : null}
              </>
            ) : null}
            <Button
              size="compact"
              label={open === tool.id ? "Kapat" : tool.running ? "Çalışıyor…" : "Aç"}
              onPress={() => setOpen(open === tool.id ? null : tool.id)}
            />
          </Card>
        );
      })}

      <Card title="Teklif ve ödeme takibi">
        <TextInput
          accessibilityLabel="Ne takip edilecek"
          placeholder="Örnek: Ali'ye logo teklifi"
          value={title}
          onChangeText={setTitle}
        />
        <Text className="text-xs text-foreground-muted">Kaç gün sonra hatırlatayım?</Text>
        <TextInput
          accessibilityLabel="Kaç gün sonra"
          keyboardType="number-pad"
          value={days}
          onChangeText={(text) => setDays(text.replace(/\D/g, "").slice(0, 3))}
        />
        <Button
          size="compact"
          label="Ekle"
          disabled={title.trim().length < 2 || days === ""}
          onPress={() => {
            const due = new Date(Date.now() + Number(days) * 86_400_000).toLocaleDateString(
              "sv-SE",
            );
            void act("follow-up", { title, due }).then((saved) => saved && setTitle(""));
          }}
        />
        {data.followUps.map((item) => (
          <Card key={item.id} title={item.title}>
            <Text className="text-xs text-foreground-muted">{item.due}</Text>
            <Button
              size="compact"
              label="Tamam"
              onPress={() => void act("follow-up/done", { id: item.id })}
            />
          </Card>
        ))}
      </Card>
    </>
  );
}
