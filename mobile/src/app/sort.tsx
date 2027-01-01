// How the list of scans is sorted, and which ones it shows.
import { Stack, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Icon, Row, Rows, SectionTitle, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { EVERYTHING, foldersOf, isFiltered, SORTS, type Sort } from "@/lib/shelf";
import { setView, useView } from "@/lib/shelf-state";
import { useTheme } from "@/lib/theme";
import { KINDS, type Kind } from "@/lib/types";

const SORT_LABEL: Readonly<Record<Sort, string>> = { newest: "Newest first", oldest: "Oldest first", changed: "Last changed", name: "By name" };
const KIND_LABEL: Readonly<Record<Kind, string>> = { document: "Documents", id: "IDs and passports", receipt: "Receipts", card: "Business cards", code: "Codes" };

interface Option {
  readonly label: string;
  readonly on: boolean;
  readonly pick: () => void;
}

function Options({ options }: { readonly options: readonly Option[] }): ReactNode {
  const { colors } = useTheme();
  return (
    <Rows
      items={options}
      keyOf={({ label }) => label}
      render={({ label, on, pick }) => <Row chevron={false} label={label} selected={on} onPress={pick} right={on ? <Icon name="check" color={colors.title} /> : null}><Txt>{label}</Txt></Row>}
    />
  );
}

export default function SortScreen(): ReactNode {
  const router = useRouter();
  const { scans } = useLibrary();
  const view = useView();
  const folders = foldersOf(scans ?? []);
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <BarText title="Done" strong onPress={() => router.back()} /> }} />
      <Screen>
        <SectionTitle>Sort</SectionTitle>
        <Options options={SORTS.map((sort) => ({ label: SORT_LABEL[sort], on: view.sort === sort, pick: () => setView({ sort }) }))} />
        <SectionTitle>Show</SectionTitle>
        <Options
          options={[
            { label: "Everything", on: view.kind === null, pick: () => setView({ kind: null }) },
            ...KINDS.filter((kind) => view.kind === kind || scans?.some((scan) => scan.kind === kind)).map((kind) => ({ label: KIND_LABEL[kind], on: view.kind === kind, pick: () => setView({ kind }) })),
          ]}
        />
        {folders.length ? (
          <>
            <SectionTitle>Folder</SectionTitle>
            <Options options={[{ label: "All folders", on: view.folder === null, pick: () => setView({ folder: null }) }, ...folders.map((folder) => ({ label: folder, on: view.folder === folder, pick: () => setView({ folder }) }))]} />
          </>
        ) : null}
        {isFiltered(view) ? <Button title="Show all scans" look="plain" onPress={() => setView({ ...EVERYTHING, sort: view.sort })} /> : null}
      </Screen>
    </>
  );
}
