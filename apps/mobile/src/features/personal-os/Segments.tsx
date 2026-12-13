import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";

/** One row of choices where exactly one is on. */
export function Segments(props: {
  readonly value: string;
  readonly options: ReadonlyArray<readonly [value: string, label: string]>;
  readonly onChange: (value: string) => void;
}) {
  return (
    <View className="flex-row gap-1 rounded-full bg-secondary p-1">
      {props.options.map(([value, label]) => (
        <Pressable
          key={value}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === props.value }}
          className={cn(
            "min-h-10 flex-1 items-center justify-center rounded-full px-2",
            value === props.value ? "bg-card" : "active:opacity-70",
          )}
          onPress={() => props.onChange(value)}
        >
          <Text
            className={cn(
              "text-sm",
              value === props.value ? "font-semibold" : "text-foreground-muted",
            )}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
