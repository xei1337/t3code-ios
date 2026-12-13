import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { HealthWatch } from "./HealthWatch";
import { type Call, type HealthData, healthOverviewPath, localToday, useData } from "./personalOs";
import { Card } from "./TodaySection";

// A phone photo is many megabytes; the model needs far less.
const MAX_EDGE = 1280;

interface Estimate {
  readonly recognized: boolean;
  readonly title: string;
  readonly kcal: number;
  readonly proteinG: number;
  readonly carbsG: number;
  readonly fatG: number;
  readonly waterMl: number;
  readonly assumptions: string;
}

/** Null when the person backed out or the camera was refused. */
async function takePhoto(source: "camera" | "library"): Promise<string | null> {
  if (source === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
    return null;
  }
  const options = { mediaTypes: ["images" as const], quality: 1 };
  const result = await (source === "camera"
    ? ImagePicker.launchCameraAsync(options)
    : ImagePicker.launchImageLibraryAsync(options));
  const asset = result.assets?.[0];
  if (result.canceled || !asset) return null;
  const size =
    asset.width >= asset.height
      ? { width: Math.min(asset.width, MAX_EDGE) }
      : { height: Math.min(asset.height, MAX_EDGE) };
  const image = await ImageManipulator.manipulate(asset.uri).resize(size).renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  image.release();
  return saved.base64 ?? null;
}

export function HealthSection({ call }: { readonly call: Call }) {
  const health = useData<HealthData>(call, healthOverviewPath());
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [kcal, setKcal] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const scan = async (source: "camera" | "library") => {
    setMessage("");
    const dataBase64 = await takePhoto(source).catch(() => null);
    if (dataBase64 === null) return setMessage("Fotoğraf alınamadı.");
    setBusy(true);
    const result = await call<{ estimate: Estimate }>("health/meal/photo", { dataBase64 });
    setBusy(false);
    if (!result?.estimate.recognized) return setMessage("Fotoğraf incelenemedi.");
    setEstimate(result.estimate);
    setKcal(String(Math.round(result.estimate.kcal)));
  };

  const write = async (path: string, body: unknown) => {
    setBusy(true);
    const saved = await call(path, body);
    await health.reload();
    setBusy(false);
    setMessage(saved ? "" : "Kaydedilemedi.");
    return saved !== null;
  };

  const confirm = async (guess: Estimate) => {
    const value = Number(kcal);
    const saved =
      guess.waterMl > 0
        ? await write("health/water", { day: localToday(), amountMl: Math.round(guess.waterMl) })
        : value > 0 &&
          (await write("health/meal", {
            day: localToday(),
            title: guess.title,
            kcalMin: value,
            kcalMax: value,
            proteinG: guess.proteinG,
            carbsG: guess.carbsG,
            fatG: guess.fatG,
            assumptions: guess.assumptions,
          }));
    if (saved) setEstimate(null);
  };

  const meals = health.data?.nutrition.meals ?? [];

  return (
    <>
      {health.data ? (
        <HealthWatch data={health.data} />
      ) : (
        <Text className="text-sm text-foreground-muted">
          {health.failed ? "Bilgisayardan veri alınamadı." : "Yükleniyor…"}
        </Text>
      )}
      <Card title="Yemek fotoğrafı">
        {estimate ? (
          <>
            <Text className="text-base">
              {estimate.waterMl > 0 ? `${estimate.waterMl} ml su` : estimate.title}. Doğru mu?
            </Text>
            {estimate.waterMl > 0 ? null : (
              <TextInput
                accessibilityLabel="Kalori"
                keyboardType="number-pad"
                value={kcal}
                onChangeText={setKcal}
              />
            )}
            <Button
              tone="primary"
              label="Evet, kaydet"
              loading={busy}
              onPress={() => void confirm(estimate)}
            />
            <Button label="Vazgeç" onPress={() => setEstimate(null)} />
          </>
        ) : (
          <>
            <Button
              tone="primary"
              label="Fotoğraf çek"
              loading={busy}
              onPress={() => void scan("camera")}
            />
            <Button label="Galeriden seç" disabled={busy} onPress={() => void scan("library")} />
          </>
        )}
        {message ? <Text className="text-sm text-foreground-muted">{message}</Text> : null}
      </Card>

      <Card title={`Su: ${health.data?.nutrition.waterMl ?? 0} ml`}>
        <View className="flex-row gap-2">
          {[250, 500].map((amountMl) => (
            <Button
              key={amountMl}
              label={`+${amountMl} ml`}
              disabled={busy}
              onPress={() => void write("health/water", { day: localToday(), amountMl })}
            />
          ))}
        </View>
      </Card>

      <Card title="Bugün yenenler">
        {meals.map((meal) => (
          <Text key={meal.id} className="text-sm">
            {meal.title} · {Math.round((meal.kcalMin + meal.kcalMax) / 2)} kcal
          </Text>
        ))}
        {meals.length === 0 ? (
          <Text className="text-sm text-foreground-muted">Henüz kayıt yok.</Text>
        ) : null}
      </Card>
    </>
  );
}
