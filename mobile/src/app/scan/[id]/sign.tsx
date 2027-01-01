import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { DrawLayer } from "@/components/DrawLayer";
import { BarText } from "@/components/header";
import { PagePicture } from "@/components/PagePicture";
import { Screen } from "@/components/Screen";
import { Button, Empty, EDGE, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { placeSignature } from "@/lib/signature";
import { useTheme } from "@/lib/theme";
import type { Point } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const PAD_RATIO = 2;
const INK = "#101f59";
/** Until someone taps another spot, the signature goes near the bottom right, where forms usually want it. */
const USUAL_SPOT: Point = { x: 0.7, y: 0.85 };

export default function Sign(): ReactNode {
  const { page: pageId } = useLocalSearchParams<{ page: string }>();
  const scan = useScan();
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { editPage } = useLibrary();
  const { working, run } = useTask("The signature didn't save");
  const [strokes, setStrokes] = useState<readonly (readonly Point[])[]>([]);
  const [spot, setSpot] = useState<Point | null>(null);

  const page = scan?.pages.find((item) => item.id === pageId);
  if (!scan || !page) return <Screen><Empty icon="document" title="This page is gone">It was deleted from this iPhone.</Empty></Screen>;

  const sheetWidth = width - 2 * EDGE;
  const sheetHeight = (sheetWidth * page.height) / page.width;
  const signature = placeSignature(strokes, spot ?? USUAL_SPOT, PAD_RATIO, page);
  const save = (): Promise<void> =>
    run(async () => {
      await editPage(scan.id, page.id, { signature });
      router.back();
    });

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" onPress={() => router.back()} />, headerRight: () => <BarText title={working ? "Saving" : "Save"} strong disabled={!signature || working} onPress={() => void save()} /> }} />
      <View style={[styles.fill, { backgroundColor: colors.ground }]}>
        <View style={styles.top}>
          <Txt kind="strong">Sign here with your finger</Txt>
          <View style={[styles.pad, { aspectRatio: PAD_RATIO, borderColor: colors.lineStrong }]} accessible accessibilityLabel="Signature pad" accessibilityHint="Draw your signature with one finger">
            <DrawLayer mode="ink" color={INK} strokes={strokes} onStroke={(stroke) => setStrokes((now) => [...now, stroke])} />
          </View>
          <View style={styles.pair}>
            <Button title="Start over" icon="undo" look="plain" disabled={!strokes.length} onPress={() => setStrokes([])} style={styles.fill} />
            {page.signature ? <Button title="Remove" look="danger" busy={working} onPress={() => void run(async () => { await editPage(scan.id, page.id, { signature: null }); router.back(); })} style={styles.fill} /> : null}
          </View>
        </View>
        <Screen>
          <Txt kind="small">Tap the page where the signature should go.</Txt>
          <Pressable accessibilityRole="button" accessibilityLabel="Place the signature on the page" onPress={({ nativeEvent }) => setSpot({ x: nativeEvent.locationX / sheetWidth, y: nativeEvent.locationY / sheetHeight })}>
            <PagePicture page={page} label="Page" width={sheetWidth}>
              {signature ? (
                <View pointerEvents="none" style={{ position: "absolute", left: signature.box.x * sheetWidth, top: signature.box.y * sheetHeight, width: signature.box.w * sheetWidth, height: signature.box.h * sheetHeight }}>
                  <DrawLayer mode="ink" color={INK} strokes={signature.strokes} />
                </View>
              ) : null}
            </PagePicture>
          </Pressable>
        </Screen>
      </View>
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 }, top: { padding: EDGE, gap: 12 }, pad: { width: "100%", borderRadius: 14, borderWidth: 1, backgroundColor: "#ffffff", overflow: "hidden" }, pair: { flexDirection: "row", gap: 10 } });
