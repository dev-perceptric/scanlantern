// Subdomain discovery helpers shared by the worker and the app: clean up names from outside sources and look up where they point.
import { randomUUID } from "node:crypto";
import { Resolver } from "node:dns/promises";
import { isHostName, isPublicIp } from "./net";

/** The most names we keep per main domain. Big companies can have thousands; past this the list stops being useful. */
export const MAX_SUBDOMAINS = 500;
/** The most names we look up per scan. Certificate logs list over 25,000 names for some domains, most of them dead. */
export const MAX_LOOKUPS = 3000;
const PROBE_LABEL_LENGTH = 12;
const DNS_TIMEOUT_MS = 3000;
const DNS_TRIES = 2;
const DNS_CONCURRENCY = 20;
const WILDCARD_PREFIX = "*.";

/** A name a source listed, and which sources listed it. */
export interface FoundName {
  readonly host: string;
  readonly sources: readonly string[];
}

/** A found name plus where it points right now. */
export interface Subdomain extends FoundName {
  readonly addresses: readonly string[];
  readonly cname: string | null;
}

function tidy(raw: string): string {
  const lower = raw.trim().toLowerCase();
  const bare = lower.startsWith(WILDCARD_PREFIX) ? lower.slice(WILDCARD_PREFIX.length) : lower;
  return bare.endsWith(".") ? bare.slice(0, -1) : bare;
}

/**
 * Keeps names that really sit under the main domain, once each, with their sources merged.
 * Tool output comes from public data anyone can write to, so every name is checked before we store it.
 */
export function cleanNames(found: readonly FoundName[], root: string): readonly FoundName[] {
  const merged = found.reduce((map, item) => {
    const host = tidy(item.host);
    if (host === root || !host.endsWith(`.${root}`) || !isHostName(host)) return map;
    return map.set(host, new Set([...(map.get(host) ?? []), ...item.sources.map(String)]));
  }, new Map<string, ReadonlySet<string>>());
  return [...merged.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([host, sources]) => ({ host, sources: [...sources].sort() }));
}

const depth = (host: string): number => host.split(".").length;

/** Names listed by more sources, and fewer levels deep, are the likeliest to be real. */
const likeliestFirst = (a: FoundName, b: FoundName): number =>
  b.sources.length - a.sources.length || depth(a.host) - depth(b.host) || a.host.localeCompare(b.host);

/** When a domain has too many names to check, picks the likeliest ones. */
export const pickForLookup = (names: readonly FoundName[]): readonly FoundName[] => [...names].sort(likeliestFirst).slice(0, MAX_LOOKUPS);

const sameAddresses = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((ip) => b.includes(ip));

/**
 * Keeps up to MAX_SUBDOMAINS names, in name order. Names with their own address come first.
 * A domain with wildcard DNS answers for every name, so names that only get the wildcard's answer count last among live ones.
 */
export function keepBest(found: readonly Subdomain[], wildcard: readonly string[]): readonly Subdomain[] {
  const own = (item: Subdomain): boolean => item.addresses.length > 0 && !(wildcard.length && sameAddresses(item.addresses, wildcard));
  const live = found.filter(own);
  const wild = found.filter((item) => item.addresses.length > 0 && !own(item));
  const dead = found.filter((item) => !item.addresses.length);
  return [...live, ...wild, ...dead].slice(0, MAX_SUBDOMAINS).sort((a, b) => a.host.localeCompare(b.host));
}

/** Runs fn on every item with at most `limit` running at once, keeping the input order. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<readonly R[]> {
  const results = new Array<R>(items.length);
  const cursor = { next: 0 };
  const work = async (): Promise<void> => {
    const index = cursor.next;
    if (index >= items.length) return;
    cursor.next = index + 1;
    results[index] = await fn(items[index]);
    await work();
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, work));
  return results;
}

/** Looks up where each name points now. A name that doesn't resolve gets an empty address list. */
export async function lookUp(names: readonly FoundName[]): Promise<readonly Subdomain[]> {
  const resolver = new Resolver({ timeout: DNS_TIMEOUT_MS, tries: DNS_TRIES });
  const none = (): string[] => [];
  return mapLimit(names, DNS_CONCURRENCY, async (name) => {
    const [v4, v6, cname] = await Promise.all([
      resolver.resolve4(name.host).catch(none),
      resolver.resolve6(name.host).catch(none),
      resolver.resolveCname(name.host).catch(none),
    ]);
    return { ...name, addresses: [...v4, ...v6], cname: cname[0] ?? null };
  });
}

/** Where a made-up name under the domain points. Anything but an empty list means the domain has wildcard DNS. */
export async function wildcardAddresses(root: string): Promise<readonly string[]> {
  const probe = `sl-${randomUUID().replaceAll("-", "").slice(0, PROBE_LABEL_LENGTH)}.${root}`;
  const [result] = await lookUp([{ host: probe, sources: [] }]);
  return result.addresses;
}

/** We only scan names whose every address is on the public internet, same as targets. */
export const canScan = (addresses: readonly string[]): boolean => addresses.length > 0 && addresses.every(isPublicIp);
