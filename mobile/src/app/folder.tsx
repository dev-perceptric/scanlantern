// Putting scans in a folder, and renaming or emptying one.
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { askName } from "@/components/dialogs";
import { BarText } from "@/components/header";
import { Screen } from "@/components/Screen";
import { Button, Icon, Row, Rows, Txt } from "@/components/ui";
import { useLibrary } from "@/lib/library";
import { folderNamed, foldersOf } from "@/lib/shelf";
import { setView, useView } from "@/lib/shelf-state";
import { useTheme } from "@/lib/theme";
import { useTask } from "@/lib/use-scan";

export default function FolderScreen(): ReactNode {
  const { ids = "" } = useLocalSearchParams<{ ids: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { scans, change } = useLibrary();
  const view = useView();
  const { working, run } = useTask("The folder didn't change");
  const chosen = (scans ?? []).filter(({ id }) => ids.split(",").includes(id));
  const folders = foldersOf(scans ?? []);
  const current = chosen.length && chosen.every(({ folder }) => folder === chosen[0].folder) ? chosen[0].folder : undefined;

  const put = (folder: string | null): void => void run(async () => {
    for (const { id } of chosen) await change(id, { folder });
    router.back();
  });
  const create = async (): Promise<void> => {
    const name = folderNamed((await askName("New folder", "What should it be called?")) ?? "", folders);
    if (name) put(name);
  };
  const rename = async (folder: string): Promise<void> => {
    const name = folderNamed((await askName("Rename this folder", "Every scan in it moves along.", folder)) ?? "", folders.filter((other) => other !== folder));
    if (!name || name === folder) return;
    await run(async () => {
      for (const scan of scans ?? []) if (scan.folder === folder) await change(scan.id, { folder: name });
      if (view.folder === folder) setView({ folder: name });
    });
  };
  return (
    <>
      <Stack.Screen options={{ headerLeft: () => <BarText title="Cancel" disabled={working} onPress={() => router.back()} /> }} />
      <Screen>
        <Button title="New folder" icon="folder" disabled={working} onPress={() => void create()} />
        {folders.length ? (
          <Rows
            items={folders}
            keyOf={(folder) => folder}
            render={(folder) => (
              <Row chevron={false} label={folder} selected={folder === current} disabled={working} onPress={() => put(folder)} right={<><Button title="Rename" look="text" disabled={working} onPress={() => void rename(folder)} />{folder === current ? <Icon name="check" color={colors.title} /> : null}</>}>
                <Txt kind="strong" numberOfLines={1}>{folder}</Txt>
                <Txt kind="small">{String(scans?.filter((scan) => scan.folder === folder).length ?? 0)}</Txt>
              </Row>
            )}
          />
        ) : <Txt kind="small">Folders keep scans that belong together in one place, such as taxes or a trip.</Txt>}
        {chosen.some(({ folder }) => folder !== null) ? <Button title="Take out of its folder" look="plain" disabled={working} onPress={() => put(null)} /> : null}
      </Screen>
    </>
  );
}
