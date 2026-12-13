// shortcut: personal build only. Shows a fatal JavaScript error instead of closing the app;
// remove once the photo crash is found.
import { Alert } from "react-native";

type Handle = (error: unknown, isFatal: boolean) => void;

const manager = (
  require("react-native/Libraries/Core/ExceptionsManager") as {
    default: { handleException: Handle };
  }
).default;
const report = manager.handleException;

manager.handleException = (error, isFatal) => {
  if (!isFatal) return report(error, false);
  const text = error instanceof Error ? `${error.message}\n\n${error.stack ?? ""}` : String(error);
  Alert.alert("Hata (ekran görüntüsü al)", text.slice(0, 1500));
};
