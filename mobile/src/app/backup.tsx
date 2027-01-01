// All scans in one locked file, and a way to start over.
import { useState, type ReactNode } from "react";
import { confirmDelete, tell } from "@/components/dialogs";
import { Field } from "@/components/Field";
import { useLock } from "@/components/Lock";
import { Screen } from "@/components/Screen";
import { Button, Notice, SectionTitle, Txt } from "@/components/ui";
import { cloud, cloudReady } from "@/lib/disk";
import { useFolderLocks } from "@/lib/folder-locks";
import { isHidden } from "@/lib/folder-rules";
import { useLibrary } from "@/lib/library";
import { passwordProblem } from "@/lib/password";
import { useSync } from "@/lib/sync-state";
import { useTask } from "@/lib/use-scan";

export default function Backup(): ReactNode {
  const { scans, folders, deleted, backUp, restoreBackup, eraseAll } = useLibrary();
  const sync = useSync();
  const { confirm } = useLock();
  const { locked, open } = useFolderLocks();
  const saving = useTask("The backup didn't save");
  const opening = useTask("The backup didn't open");
  const erasing = useTask("Not everything was deleted");
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const busy = saving.working || opening.working || erasing.working;
  const wrong = passwordProblem(password);
  const count = (scans?.length ?? 0) + deleted.length;

  const save = (): void => {
    setTried(true);
    if (wrong) return;
    void saving.run(async () => {
      // The backup also holds the scans in locked folders.
      if (folders.some((folder) => isHidden({ folder }, locked, open)) && !(await confirm("Back up locked folders too"))) return;
      await backUp(password);
    });
  };
  const bringBack = (): void => void opening.run(async () => {
    const back = await restoreBackup();
    if (back !== null) tell("Your scans are back", back === 1 ? "One scan was in this backup." : `${back} scans were in this backup.`);
  });
  const clearCloud = async (): Promise<void> => {
    if (!(await cloudReady())) throw new Error("iCloud isn't available right now.");
    await cloud.remove(await cloud.list());
  };
  return (
    <Screen>
      <SectionTitle>Make a backup</SectionTitle>
      <Txt kind="small">{"The file holds every scan, including what's under your black boxes, so it's always locked with a password. Keep it somewhere safe, such as a computer or a USB stick."}</Txt>
      <Field label="Password for the backup" value={password} onChangeText={setPassword} autoCapitalize="none" autoCorrect={false} spellCheck={false} textContentType="none" autoComplete="off" />
      {tried && wrong ? <Notice icon="warn" tone="warn">{wrong}</Notice> : <Txt kind="small">{"Write it down. Nobody can open the backup without it, and we can't recover it."}</Txt>}
      <Button title="Save a backup" icon="backup" busy={saving.working} disabled={busy || !(scans?.length || folders.length)} onPress={save} />
      <SectionTitle>Open a backup</SectionTitle>
      <Txt kind="small">Your scans from the file are added to the ones here. Nothing on this iPhone is lost, and newer changes stay.</Txt>
      <Button title="Open a backup" look="plain" icon="files" busy={opening.working} disabled={busy} onPress={bringBack} />
      <SectionTitle>Delete everything</SectionTitle>
      <Txt kind="small">{sync.enabled ? "This removes every scan and saved signature from this iPhone, and the scans from iCloud and your other iPhones." : "This removes every scan and saved signature from this iPhone. Copies in iCloud from an earlier sync stay until you delete them too."}</Txt>
      <Button title="Delete everything" look="danger" icon="trash" busy={erasing.working} disabled={busy} onPress={() => confirmDelete(count === 1 ? "Delete your scan for good?" : `Delete all ${count} scans for good?`, "You can't undo this. A backup you saved earlier still works.", () => void erasing.run(eraseAll))} />
      {sync.enabled ? null : <Button title="Delete iCloud copies" look="danger" icon="cloud" disabled={busy} onPress={() => confirmDelete("Delete the copies in iCloud?", "Scans on your iPhones stay. An iPhone with sync turned on will save its scans to iCloud again.", () => void erasing.run(clearCloud))} />}
    </Screen>
  );
}
