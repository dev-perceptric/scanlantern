// Picking the scan that some pages move to.
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { BarText } from "@/components/header";
import { ScanRows } from "@/components/ScanRows";
import { Screen } from "@/components/Screen";
import { Empty, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { useScan, useTask } from "@/lib/use-scan";

export default function MovePages(): ReactNode {
  const { pages = "" } = useLocalSearchParams<{ pages: string }>();
  const scan = useScan();
  const router = useRouter();
  const { scans, movePages } = useLibrary();
  const { working, run } = useTask("The pages didn't move");
  const others = (scans ?? []).filter(({ id, pages: own }) => id !== scan?.id && own.length);
  const moveTo = (id: string): void => void run(async () => {
    if (!scan) return;
    await movePages(scan.id, pages.split(","), id);
    router.dismissTo("/");
    router.push(`/scan/${id}`);
  });
  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" disabled={working} onPress={() => router.back()} /> }} />
      <Screen>
        {others.length ? (
          <>
            <Txt kind="small">The pages go to the end of the scan you pick, and leave this one.</Txt>
            <ScanRows scans={others} disabled={working} onPick={moveTo} />
          </>
        ) : <Empty icon="pages" title="No other scans yet">Once you have a second scan, you can move pages to it here.</Empty>}
      </Screen>
    </>
  );
}
