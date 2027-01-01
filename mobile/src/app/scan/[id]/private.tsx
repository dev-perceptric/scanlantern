// Suggests details to black out before sharing. You pick which ones.
import { Stack, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Empty, Icon, Row, Rows, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { findPrivate, withHidden, type Detail, type DetailType } from "@/lib/private";
import { useTheme } from "@/lib/theme";
import type { Scan } from "@/lib/types";
import { useScan, useTask } from "@/lib/use-scan";

const LABEL: Readonly<Record<DetailType, string>> = { card: "Card number", account: "Account number", tax: "Social Security number", id: "ID or member number", birth: "Date of birth", email: "Email address", phone: "Phone number" };
/** People usually share these on purpose, so they start out unpicked. */
const PUBLIC: readonly DetailType[] = ["email", "phone"];

function Picker({ scan, details }: { readonly scan: Scan; readonly details: readonly Detail[] }): ReactNode {
  const router = useRouter();
  const { colors } = useTheme();
  const { editPage } = useLibrary();
  const { working, run } = useTask("The details weren't blacked out");
  const [picked, setPicked] = useState<readonly Detail[]>(() => details.filter(({ type }) => !PUBLIC.includes(type)));
  const hide = (): Promise<void> =>
    run(async () => {
      for (const [index, page] of scan.pages.entries()) {
        const mine = picked.filter((detail) => detail.page === index);
        if (mine.length) await editPage(scan.id, page.id, { marks: mine.reduce(withHidden, page.marks) });
      }
      router.back();
    });
  return (
    <Screen>
      <Txt kind="small">{"These look private. Pick what you want to black out. We can miss things, so it's worth a look at each page too."}</Txt>
      <Rows
        items={details}
        keyOf={(detail) => `${detail.page}-${detail.boxes[0].x}-${detail.boxes[0].y}`}
        render={(detail) => {
          const on = picked.includes(detail);
          return (
            <Row chevron={false} label={`${LABEL[detail.type]}. ${detail.text}`} selected={on} disabled={working} onPress={() => setPicked(on ? picked.filter((other) => other !== detail) : [...picked, detail])} right={<Icon name={on ? "select" : "circle"} size={24} color={on ? colors.accent : colors.text} />}>
              <Txt kind="strong" numberOfLines={2}>{detail.text}</Txt>
              <Txt kind="small">{scan.pages.length > 1 ? `${LABEL[detail.type]}, page ${detail.page + 1}` : LABEL[detail.type]}</Txt>
            </Row>
          );
        }}
      />
      <Button title={picked.length === 1 ? "Black out 1 detail" : `Black out ${picked.length} details`} icon="mark" busy={working} disabled={!picked.length} onPress={() => void hide()} />
      <Txt kind="small">You can move or remove each black box afterwards, by tapping the page.</Txt>
    </Screen>
  );
}

export default function PrivateDetails(): ReactNode {
  const scan = useScan();
  const router = useRouter();
  const [details] = useState(() => (scan ? findPrivate(scan.pages, scan.kind === "id") : []));
  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Close" onPress={() => router.back()} /> }} />
      {scan && details.length ? <Picker scan={scan} details={details} /> : <Screen><Empty icon="check" title="Nothing stood out">{"We didn't spot any card, account or ID numbers. We can miss things, so it's worth a look at each page yourself."}</Empty></Screen>}
    </>
  );
}
