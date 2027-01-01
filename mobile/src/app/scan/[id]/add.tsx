import { Stack, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Empty, Icon, Notice, Row, Rows, SectionTitle, Txt, type IconName } from "@/components/ui";
import { hasCamera } from "@/lib/disk";
import { useLibrary, type Source } from "@/lib/library";
import { useTheme } from "@/lib/theme";
import { detailOf } from "@/lib/title";
import { useScan, useTask } from "@/lib/use-scan";

const SOURCES: readonly { readonly from: Source; readonly icon: IconName; readonly label: string }[] = [
  { from: "camera", icon: "camera", label: "Scan with the camera" },
  { from: "photos", icon: "photos", label: "Pick photos" },
  { from: "files", icon: "files", label: "Open a PDF or picture from Files" },
];

export default function AddPages(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const { scans, add, combine, busy } = useLibrary();
  const { colors } = useTheme();
  const { working, run } = useTask("Those pages weren't added");
  if (!scan) return <Screen><Empty icon="document" title="This scan is gone">It was deleted.</Empty></Screen>;

  const others = (scans ?? []).filter((item) => item.id !== scan.id && item.pages.length);
  const addFrom = (from: Source): void => void run(async () => {
    if (await add(from, scan.id)) router.back();
  });
  const addScan = (id: string): void => void run(async () => {
    await combine(scan.id, id);
    router.back();
  });

  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" disabled={working} onPress={() => router.back()} /> }} />
      <Screen>
        {busy ? <Notice>{busy}</Notice> : null}
        <Rows
          items={SOURCES.filter(({ from }) => from !== "camera" || hasCamera())}
          keyOf={({ from }) => from}
          render={({ from, icon, label }) => (
            <Row label={label} disabled={working} onPress={() => addFrom(from)} right={<Icon name={icon} size={20} color={colors.accent} />}><Txt>{label}</Txt></Row>
          )}
        />
        {others.length ? (
          <>
            <SectionTitle>From another scan</SectionTitle>
            <Txt kind="small">Its pages are copied to the end of this one. The other scan stays as it is.</Txt>
            <Rows
              items={others}
              keyOf={({ id }) => id}
              render={(item) => (
                <Row label={`${item.title}. ${detailOf(item)}`} disabled={working} onPress={() => addScan(item.id)} right={<Icon name={item.kind} size={20} color={colors.kindInk[item.kind]} />}>
                  <Txt kind="strong" numberOfLines={2}>{item.title}</Txt>
                  <Txt kind="small">{detailOf(item)}</Txt>
                </Row>
              )}
            />
          </>
        ) : null}
      </Screen>
    </>
  );
}
