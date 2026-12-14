import * as Option from "effect/Option";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { usePreparedConnection } from "../../state/session";
import {
  useSavedEnvironmentLabels,
  useSavedRemoteConnections,
} from "../../state/use-remote-environment-registry";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { AcademySection } from "./AcademySection";
import { AgentsSection } from "./AgentsSection";
import { HealthSection } from "./HealthSection";
import { IncomeSection } from "./IncomeSection";
import { JobsSection } from "./JobsSection";
import { NewsSection } from "./NewsSection";
import { RadarSection } from "./RadarSection";
import { callWith } from "./personalOs";
import { ShiftSection } from "./ShiftSection";
import { TodaySection } from "./TodaySection";

const SECTIONS = [
  ["Bugün", TodaySection],
  ["Vardiya", ShiftSection],
  ["Haber", NewsSection],
  ["Radar", RadarSection],
  ["Sağlık", HealthSection],
  ["Kariyer", JobsSection],
  ["Gelir", IncomeSection],
  ["Akademi", AcademySection],
  ["Ajanlar", AgentsSection],
] as const;

export function AssistantRouteScreen() {
  const insets = useSafeAreaInsets();
  const { savedConnectionsById } = useSavedRemoteConnections();
  const labels = useSavedEnvironmentLabels();
  const ids = Object.values(savedConnectionsById).map((connection) => connection.environmentId);
  const [chosen, setChosen] = useState(0);
  const [section, setSection] = useState(0);
  const environmentId = ids[chosen] ?? ids[0] ?? null;
  const prepared = usePreparedConnection(environmentId);
  const Section = SECTIONS[section]?.[1] ?? TodaySection;

  return (
    <SettingsScreen title="Asistanım">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        className="flex-1"
        contentContainerClassName="gap-4 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 18) + 18 }}
      >
        {ids.length > 1 ? (
          <View className="flex-row flex-wrap gap-2">
            {ids.map((id, index) => (
              <Button
                key={id}
                size="compact"
                tone={id === environmentId ? "primary" : "secondary"}
                label={labels.get(id) ?? `Bilgisayar ${index + 1}`}
                onPress={() => setChosen(index)}
              />
            ))}
          </View>
        ) : null}
        <View className="flex-row flex-wrap gap-2">
          {SECTIONS.map(([label], index) => (
            <Button
              key={label}
              size="compact"
              tone={index === section ? "primary" : "secondary"}
              label={label}
              onPress={() => setSection(index)}
            />
          ))}
        </View>
        {Option.isSome(prepared) ? (
          // A different computer starts from empty rather than showing the last one's data.
          <Section
            key={environmentId}
            call={callWith(prepared.value)}
            environmentId={prepared.value.environmentId}
          />
        ) : (
          <Text className="text-sm text-foreground-muted">
            Bilgisayarına bağlanılamıyor. T3 Code Türkçe açık ve Tailscale bağlı olmalı.
          </Text>
        )}
      </ScrollView>
    </SettingsScreen>
  );
}
