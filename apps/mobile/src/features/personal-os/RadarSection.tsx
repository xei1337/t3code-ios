import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, useData } from "./personalOs";
import { RadarSkill } from "./RadarSkill";
import { Card } from "./TodaySection";

interface RadarData {
  readonly skills: ReadonlyArray<{ readonly folder: string; readonly source: string }>;
  readonly repos: ReadonlyArray<{
    readonly name: string;
    readonly description: string;
    readonly summary: string | null;
    readonly stars: number;
    readonly weekGain: number | null;
    readonly score: number;
    readonly saved: boolean;
    readonly analysis: string | null;
  }>;
}

export function RadarSection({ call }: { readonly call: Call }) {
  const radar = useData<RadarData>(call, "radar");
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (name: string, path: string, body: unknown) => {
    setBusy(name);
    await call(`radar/${path}`, body);
    await radar.reload();
    setBusy(null);
  };

  return (
    <Card title="AI Radar">
      {radar.data?.skills.map((skill) => (
        <View key={skill.folder} className="flex-row items-center justify-between gap-2">
          <Text className="flex-1 text-sm">Kurulu skill: {skill.folder}</Text>
          <Button
            size="compact"
            label="Kaldır"
            onPress={() => void act(skill.source, "skill/remove", { folder: skill.folder })}
          />
        </View>
      ))}
      {radar.failed ? <Text className="text-sm">Radar verisi alınamadı.</Text> : null}
      {radar.data?.repos.slice(0, 20).map((repo) => (
        <View key={repo.name} className="gap-2 py-2">
          <Pressable
            accessibilityRole="link"
            className="active:opacity-70"
            onPress={() => void Linking.openURL(`https://github.com/${repo.name}`)}
          >
            <Text className="text-sm font-semibold">
              {repo.name} · {repo.score}/100
            </Text>
          </Pressable>
          <Text className="text-sm">{repo.summary ?? repo.description}</Text>
          <Text className="text-xs text-foreground-muted">
            {repo.stars} yıldız
            {repo.weekGain === null ? "" : ` · 7 günde +${repo.weekGain}`}
          </Text>
          {repo.analysis ? <Text className="text-sm">{repo.analysis}</Text> : null}
          <View className="flex-row gap-2">
            <Button
              size="compact"
              label={repo.saved ? "Kaydedildi" : "Kaydet"}
              onPress={() =>
                void act(repo.name, "status", {
                  name: repo.name,
                  status: repo.saved ? null : "saved",
                })
              }
            />
            <Button
              size="compact"
              label="Analiz et"
              loading={busy === repo.name}
              onPress={() => void act(repo.name, "analyze", { name: repo.name })}
            />
          </View>
          <RadarSkill call={call} name={repo.name} onInstalled={radar.reload} />
        </View>
      ))}
      {radar.data?.repos.length === 0 ? (
        <Text className="text-sm text-foreground-muted">İlk tarama birkaç dakika sürer.</Text>
      ) : null}
    </Card>
  );
}
