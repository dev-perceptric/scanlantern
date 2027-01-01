import type { ReactNode } from "react";
import { useTheme } from "@/lib/theme";
import { detailOf } from "@/lib/title";
import type { Scan } from "@/lib/types";
import { Icon, Row, Rows, Txt } from "./ui";

/** A list of scans to pick one from. */
export function ScanRows({ scans, onPick, disabled }: { readonly scans: readonly Scan[]; readonly onPick: (id: string) => void; readonly disabled: boolean }): ReactNode {
  const { colors } = useTheme();
  return (
    <Rows
      items={scans}
      keyOf={({ id }) => id}
      render={(scan) => (
        <Row label={`${scan.title}. ${detailOf(scan)}`} disabled={disabled} onPress={() => onPick(scan.id)} right={<Icon name={scan.kind} size={20} color={colors.kindInk[scan.kind]} />}>
          <Txt kind="strong" numberOfLines={2}>{scan.title}</Txt>
          <Txt kind="small">{detailOf(scan)}</Txt>
        </Row>
      )}
    />
  );
}
