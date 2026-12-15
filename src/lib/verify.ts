import { promises as dns } from "node:dns";
import { sql } from "./db";
import { rootDomain } from "./net";
import { safeGet } from "./checks/http";

export type VerifyMethod = "dns" | "file" | "parent";

export const VERIFY_PREFIX = "scanlantern-verify=";
export const VERIFY_FILE_PATH = "/.well-known/scanlantern-verify.txt";
export const dnsRecordName = (host: string): string => `_scanlantern.${host}`;
export const proofValue = (token: string): string => `${VERIFY_PREFIX}${token}`;

async function viaDns(host: string, token: string): Promise<boolean> {
  try {
    const records = (await dns.resolveTxt(dnsRecordName(host))).map((parts) => parts.join("").trim());
    return records.includes(proofValue(token));
  } catch {
    return false;
  }
}

async function viaFile(host: string, token: string): Promise<boolean> {
  const tries = [`https://${host}${VERIFY_FILE_PATH}`, `http://${host}${VERIFY_FILE_PATH}`];
  const results = await Promise.all(
    tries.map(async (url) => {
      try {
        const res = await safeGet(url);
        return res.body.includes(proofValue(token)) || res.body.trim() === token;
      } catch {
        return false;
      }
    }),
  );
  return results.some(Boolean);
}

export async function viaParent(workspaceId: string, host: string): Promise<boolean> {
  const root = rootDomain(host);
  if (root === host) return false;
  const [row] = await sql`
    select 1 from targets
    where workspace_id = ${workspaceId} and host = ${root} and verified_at is not null and verify_method <> 'parent' and not verify_lapsed`;
  return Boolean(row);
}

/** Proves the workspace controls the host. A verified root domain covers all of its subdomains. */
export async function checkOwnership(workspaceId: string, host: string, token: string): Promise<VerifyMethod | undefined> {
  if (await viaParent(workspaceId, host)) return "parent";
  if (!token) return undefined;
  if (await viaDns(host, token)) return "dns";
  if (await viaFile(host, token)) return "file";
  return undefined;
}
