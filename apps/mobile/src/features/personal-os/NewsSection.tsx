import { Image } from "expo-image";
import { useState } from "react";
import { Linking, Pressable } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { type Call, type NewsData, useData } from "./personalOs";
import { Card } from "./TodaySection";

export function NewsSection({ call }: { readonly call: Call }) {
  const news = useData<NewsData>(call, "news");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setBusy(true);
    await call("news/refresh", {});
    await news.reload();
    setBusy(false);
  };

  return (
    <Card title="Haber">
      <Button label="Yenile" size="compact" loading={busy} onPress={() => void refresh()} />
      {news.failed ? <Text className="text-sm">Haberler alınamadı.</Text> : null}
      {news.data?.items.slice(0, 40).map((item) => (
        <Pressable
          key={item.dedupHash}
          accessibilityRole="link"
          className="flex-row items-center gap-3 py-1 active:opacity-70"
          onPress={() => {
            // Feed links are outside input, so only web addresses open.
            if (/^https?:\/\//i.test(item.url)) void Linking.openURL(item.url);
          }}
        >
          {item.imageUrl ? (
            <Image
              source={item.imageUrl}
              style={{ width: 72, height: 56, borderRadius: 8 }}
              contentFit="cover"
            />
          ) : null}
          <Text className="flex-1 text-sm">{item.title}</Text>
        </Pressable>
      ))}
      {news.data?.items.length === 0 ? (
        <Text className="text-sm text-foreground-muted">
          Kaynakları bilgisayardaki Haber sekmesinden ekle.
        </Text>
      ) : null}
    </Card>
  );
}
