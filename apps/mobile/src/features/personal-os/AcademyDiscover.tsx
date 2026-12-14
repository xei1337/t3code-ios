import { useState } from "react";
import { Linking, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, useData } from "./personalOs";
import { Card } from "./TodaySection";

interface Discovery {
  readonly repos: ReadonlyArray<{
    readonly name: string;
    readonly category: string;
    readonly description: string;
    readonly summary: string | null;
    readonly level: string | null;
    readonly benefit: string | null;
    readonly license: string | null;
    readonly stars: number;
    readonly saved: boolean;
  }>;
  readonly topics: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly scanning: boolean;
}

/** Study repositories the computer's radar found; statistics are GitHub's, level is a model's. */
export function AcademyDiscover({ call }: { readonly call: Call }) {
  const discovery = useData<Discovery>(call, "radar/learn");
  const [chosen, setChosen] = useState("learn-english");
  const data = discovery.data;
  if (!data) {
    return (
      <Text className="text-sm text-foreground-muted">
        {discovery.failed ? "Bilgisayardan veri alınamadı." : "Yükleniyor…"}
      </Text>
    );
  }
  const shown = data.repos.filter((repo) =>
    chosen === "saved" ? repo.saved : repo.category === chosen,
  );
  const act = async (path: string, body: unknown) => {
    await call(`radar/${path}`, body);
    await discovery.reload();
  };

  return (
    <>
      <View className="flex-row flex-wrap gap-2">
        {[...data.topics, { id: "saved", label: "Kaydedilenler" }].map((topic) => (
          <Button
            key={topic.id}
            size="compact"
            tone={topic.id === chosen ? "primary" : "secondary"}
            label={topic.label}
            onPress={() => setChosen(topic.id)}
          />
        ))}
      </View>
      {shown.map((repo) => (
        <Card key={repo.name} title={repo.name}>
          <Text className="text-sm">{repo.summary ?? repo.description}</Text>
          {repo.benefit ? (
            <Text className="text-sm text-foreground-muted">Ne öğretir: {repo.benefit}</Text>
          ) : null}
          <Text className="text-xs text-foreground-muted">
            {[repo.level, `${repo.stars.toLocaleString("tr-TR")} yıldız`, repo.license]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Button
              size="compact"
              tone="primary"
              label="GitHub'da aç"
              onPress={() => void Linking.openURL(`https://github.com/${repo.name}`)}
            />
            <Button
              size="compact"
              label={repo.saved ? "Kaydedildi" : "Kaydet"}
              onPress={() =>
                void act("status", { name: repo.name, status: repo.saved ? null : "saved" })
              }
            />
            <Button
              size="compact"
              tone="text"
              label="Gösterme"
              onPress={() => void act("status", { name: repo.name, status: "hidden" })}
            />
          </View>
        </Card>
      ))}
      {shown.length === 0 ? (
        <Text className="py-4 text-center text-sm text-foreground-muted">
          Burada henüz bir şey yok.
        </Text>
      ) : null}
      <Button
        tone="text"
        label={data.scanning ? "GitHub taranıyor…" : "Şimdi tara"}
        disabled={data.scanning}
        onPress={() => void act("scan", {})}
      />
    </>
  );
}
