import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as Linking from "expo-linking";
import { Stack, useRouter } from "expo-router";
import { useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { problem } from "@/components/dialogs";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Empty, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import type { Code } from "@/lib/types";

const FORMATS = ["qr", "aztec", "datamatrix", "pdf417", "ean13", "ean8", "upc_e", "upc_a", "itf14", "code128", "code39", "code93", "codabar"] as const;

export default function Codes(): ReactNode {
  const router = useRouter();
  const { addCode } = useLibrary();
  const [permission, ask] = useCameraPermissions();
  const done = useRef(false);

  const found = async (code: Code): Promise<void> => {
    if (done.current || !code.value) return;
    done.current = true; // the camera reports the same code many times a second
    try {
      const scan = await addCode({ ...code, format: code.format.replace("_", "") });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      router.replace(`/scan/${scan.id}`);
    } catch (error) {
      done.current = false;
      problem("That code didn't save", error);
    }
  };

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" onPress={() => router.back()} />, headerRight: () => <BarText title="Make one" onPress={() => router.push("/make-code")} /> }} />
      {permission?.granted ? (
        <View style={styles.fill}>
          <CameraView style={styles.fill} facing="back" barcodeScannerSettings={{ barcodeTypes: [...FORMATS] }} onBarcodeScanned={({ data, type }) => void found({ value: data, format: type })} />
          <View style={styles.hint} pointerEvents="none">
            <Txt kind="strong" style={styles.light}>{"Point at a QR code or barcode. We won't open anything by ourselves."}</Txt>
          </View>
        </View>
      ) : (
        <Screen>
          <Empty icon="code" title="Use the camera to read codes" action={permission && !permission.canAskAgain ? <Button title="Open Settings" onPress={() => void Linking.openSettings()} /> : <Button title="Continue" disabled={!permission} onPress={() => void ask()} />}>
            {permission && !permission.canAskAgain ? "The camera is off for ScanLantern. Turn it on in Settings to scan codes." : "Your iPhone will ask for permission next. The picture is read on this phone and never saved."}
          </Empty>
        </Screen>
      )}
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, hint: { position: "absolute", left: 24, right: 24, bottom: 48, padding: 16, borderRadius: 14, backgroundColor: "#000000b3" }, light: { color: "#ffffff", textAlign: "center" } });
