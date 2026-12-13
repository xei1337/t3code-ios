/** Money-making helpers: pick one from the list, fill its box, use the draft yourself. */
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import * as Sharing from "expo-sharing";
import { useEffect, useEffectEvent, useState } from "react";
import { Linking, Pressable, View } from "react-native";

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

const GROUPS = [
  { title: "İçerik", ids: ["video", "repurpose", "trends", "performance"] },
  { title: "İş ve satış", ids: ["freelance", "local", "contests", "portfolio"] },
  { title: "Ürün", ids: ["product", "secondhand", "publish"] },
];
const FOLLOW_UPS = "follow-ups";

type Tool = IncomeData["tools"][number];
type Act = (path: string, body: unknown) => Promise<boolean>;

// The phone has no markdown view here; the marks only get in the way.
const plain = (text: string) => text.replace(/^#{1,4}\s*/gm, "").replace(/\*\*/g, "");

function Row(props: {
  readonly title: string;
  readonly note: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.title}
      className="min-h-12 flex-row items-center justify-between gap-3 active:opacity-70"
      onPress={props.onPress}
    >
      <Text className="flex-1 text-base">{props.title}</Text>
      <Text className="text-xs text-foreground-muted">{props.note} ›</Text>
    </Pressable>
  );
}

function ToolView({
  call,
  tool,
  act,
}: {
  readonly call: Call;
  readonly tool: Tool;
  readonly act: Act;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const input = draft ?? tool.input;
  return (
    <>
      <Card title={tool.title}>
        {tool.daily ? (
          <Text className="text-xs text-foreground-muted">Her gün kendisi de bakar.</Text>
        ) : null}
        <TextInput
          accessibilityLabel={tool.title}
          multiline
          placeholder={tool.hint}
          value={input}
          onChangeText={setDraft}
        />
        <Button
          fullWidth
          tone="primary"
          label={tool.running ? "Çalışıyor…" : "Çalıştır"}
          disabled={tool.running || input.trim() === ""}
          onPress={() => void act("run", { id: tool.id, input })}
        />
        {tool.running ? (
          <Text className="text-xs text-foreground-muted">
            Görsel ve video birkaç dakika sürebilir.
          </Text>
        ) : null}
        {tool.input ? (
          <Button
            size="compact"
            tone="text"
            label={tool.daily ? "Durdur ve temizle" : "Temizle"}
            onPress={() => {
              setDraft(null);
              void act("clear", { id: tool.id });
            }}
          />
        ) : null}
      </Card>

      {tool.result ? (
        <>
          <Card title="Sonuç">
            {tool.result.media?.map((name) => (
              <Media key={name} call={call} name={name} />
            ))}
            <Text selectable className="text-sm">
              {plain(tool.result.text)}
            </Text>
            <Button
              size="compact"
              label="Metni kopyala"
              onPress={() => void Clipboard.setStringAsync(tool.result!.text)}
            />
          </Card>
          {tool.result.links.length > 0 ? (
            <View className="rounded-2xl bg-card px-4">
              {tool.result.links.map((link) => (
                <Row
                  key={link.url}
                  title={link.label}
                  note=""
                  onPress={() => void Linking.openURL(link.url)}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function FollowUps({ items, act }: { readonly items: IncomeData["followUps"]; readonly act: Act }) {
  const [title, setTitle] = useState("");
  const [days, setDays] = useState("3");
  return (
    <>
      <Card title="Yeni takip">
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
          fullWidth
          tone="primary"
          label="Ekle"
          disabled={title.trim().length < 2 || days === ""}
          onPress={() => {
            const due = new Date(Date.now() + Number(days) * 86_400_000).toLocaleDateString(
              "sv-SE",
            );
            void act("follow-up", { title, due }).then((saved) => saved && setTitle(""));
          }}
        />
      </Card>
      {items.map((item) => (
        <Card key={item.id} title={item.title}>
          <Text className="text-xs text-foreground-muted">{item.due}</Text>
          <Button
            size="compact"
            label="Tamam"
            onPress={() => void act("follow-up/done", { id: item.id })}
          />
        </Card>
      ))}
    </>
  );
}

export function IncomeSection({ call }: { readonly call: Call }) {
  const income = useData<IncomeData>(call, "income");
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const act: Act = async (path, body) => {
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

  const tool = data.tools.find((item) => item.id === open);
  if (open !== null) {
    return (
      <>
        <Button size="compact" tone="text" label="‹ Tüm araçlar" onPress={() => setOpen(null)} />
        {message ? <Text className="text-sm text-danger-foreground">{message}</Text> : null}
        {tool ? (
          <ToolView key={tool.id} call={call} tool={tool} act={act} />
        ) : (
          <FollowUps items={data.followUps} act={act} />
        )}
      </>
    );
  }

  return (
    <>
      {GROUPS.map((group) => (
        <View key={group.title} className="rounded-2xl bg-card px-4 pt-3 pb-1">
          <Text className="text-xs font-semibold text-foreground-muted">
            {group.title.toLocaleUpperCase("tr")}
          </Text>
          {group.ids.map((id) => {
            const entry = data.tools.find((item) => item.id === id);
            return entry ? (
              <Row
                key={id}
                title={entry.title}
                note={entry.running ? "çalışıyor" : entry.result ? "sonuç var" : ""}
                onPress={() => setOpen(id)}
              />
            ) : null;
          })}
        </View>
      ))}
      <View className="rounded-2xl bg-card px-4 py-1">
        <Row
          title="Teklif ve ödeme takibi"
          note={data.followUps.length > 0 ? String(data.followUps.length) : ""}
          onPress={() => setOpen(FOLLOW_UPS)}
        />
      </View>
      <Text className="text-xs text-foreground-muted">
        Hiçbir şey kendiliğinden paylaşılmaz ya da gönderilmez.
      </Text>
    </>
  );
}
