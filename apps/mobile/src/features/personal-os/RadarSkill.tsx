/** Finds a repository's SKILL.md files and installs one after showing it. */
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import type { Call } from "./personalOs";

interface Shown {
  readonly path: string;
  readonly content: string;
  readonly hash: string;
  readonly problem: string | null;
}

export function RadarSkill({
  call,
  name,
  onInstalled,
}: {
  readonly call: Call;
  readonly name: string;
  readonly onInstalled: () => Promise<void>;
}) {
  const [paths, setPaths] = useState<ReadonlyArray<string> | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    await work();
    setBusy(false);
  };
  const find = () =>
    run(async () => {
      const result = await call<{ paths: ReadonlyArray<string> }>("radar/skills", { name });
      if (!result) return setMessage("GitHub okunamadı.");
      setPaths(result.paths);
      if (result.paths.length === 0) setMessage("Bu projede kurulacak skill yok.");
    });
  const open = (path: string) =>
    run(async () => {
      const result = await call<Omit<Shown, "path">>("radar/skill", { name, path });
      if (!result) return setMessage("Dosya okunamadı.");
      setShown({ path, ...result });
    });
  const install = ({ path, hash }: Shown) =>
    run(async () => {
      const result = await call<{ problem: string | null }>("radar/skill/install", {
        name,
        path,
        hash,
      });
      if (!result) return setMessage("Kurulamadı.");
      if (result.problem !== null) return setMessage(result.problem);
      setShown(null);
      setPaths(null);
      setMessage("Claude skill'lerine kuruldu.");
      await onInstalled();
    });

  return (
    <View className="gap-2">
      {shown ? (
        <>
          <Text className="text-xs font-semibold">{shown.path}</Text>
          <Text className="text-xs text-foreground-muted">{shown.content}</Text>
          {shown.problem ? <Text className="text-sm">Kurulamaz: {shown.problem}</Text> : null}
          <View className="flex-row gap-2">
            {shown.problem ? null : (
              <Button
                size="compact"
                tone="primary"
                label="Okudum, kur"
                loading={busy}
                onPress={() => void install(shown)}
              />
            )}
            <Button size="compact" label="Vazgeç" onPress={() => setShown(null)} />
          </View>
        </>
      ) : paths && paths.length > 0 ? (
        <>
          {paths.map((path) => (
            <Button
              key={path}
              size="compact"
              label={path.split("/").at(-2) ?? path}
              disabled={busy}
              onPress={() => void open(path)}
            />
          ))}
          <Button size="compact" label="Kapat" onPress={() => setPaths(null)} />
        </>
      ) : (
        <Button size="compact" label="Skill kur" loading={busy} onPress={() => void find()} />
      )}
      {message ? <Text className="text-xs text-foreground-muted">{message}</Text> : null}
    </View>
  );
}
