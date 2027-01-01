// The findings list: filters, more pages while scrolling, and a fresh look when the screen comes back.
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { useSession } from "./session";
import type { Finding, Page } from "./types";

const PAGE_SIZE = 50;

interface Loaded {
  readonly key: string;
  readonly rows: readonly Finding[];
  readonly next: number | null;
  readonly at: number;
}

export interface FindingsList {
  readonly rows: readonly Finding[] | null;
  readonly at: number | null;
  readonly error: string | null;
  readonly refreshing: boolean;
  readonly loadingMore: boolean;
  readonly refresh: () => Promise<void>;
  readonly more: () => void;
}

/** New findings can push old ones onto the next page, so the same one may arrive twice. */
const merge = (rows: readonly Finding[], added: readonly Finding[]): readonly Finding[] => {
  const seen = new Set(rows.map((row) => row.id));
  return [...rows, ...added.filter((row) => !seen.has(row.id))];
};

export function useFindings(): FindingsList {
  const { api, filters, workspace, cache } = useSession();
  const query = new URLSearchParams({ status: filters.status, limit: String(PAGE_SIZE) });
  if (filters.severity) query.set("severity", filters.severity);
  if (filters.target) query.set("target_id", filters.target.id);
  const path = `/findings?${query.toString()}`;
  const key = `${workspace?.id ?? ""}:${path}:list`;
  const [, redraw] = useState(0);
  const [problem, setProblem] = useState<{ readonly key: string; readonly text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const newest = useRef(0);

  const loaded = cache.get(key)?.data as Loaded | undefined; // only this hook writes keys that end in ":list"

  const load = useCallback(
    async (from: "start" | "next") => {
      if (!workspace) return;
      newest.current += 1;
      const turn = newest.current;
      const before = cache.get(key)?.data as Loaded | undefined;
      try {
        // From the start, it loads as many rows as were on screen, so the list doesn't jump back up.
        const wanted = from === "start" ? Math.max(before?.rows.length ?? 0, 1) : (before?.rows.length ?? 0) + 1;
        let rows: readonly Finding[] = from === "start" ? [] : (before?.rows ?? []);
        let next: number | null = from === "start" ? 0 : (before?.next ?? null);
        while (next !== null && rows.length < wanted) {
          const page: Page<Finding> = await api<Page<Finding>>(`${path}&offset=${next}`);
          if (turn !== newest.current) return;
          rows = merge(rows, page.data);
          next = page.next_offset;
        }
        const at = Date.now();
        cache.set(key, { data: { key, rows, next, at } satisfies Loaded, at });
        setProblem(null);
        redraw((count) => count + 1);
      } catch (error) {
        if (turn === newest.current) setProblem({ key, text: error instanceof Error ? error.message : "Something went wrong. Try again." });
      }
    },
    [api, cache, key, path, workspace?.id],
  );

  useFocusEffect(
    useCallback(() => {
      void load("start");
    }, [load]),
  );

  return {
    rows: loaded?.rows ?? null,
    at: loaded?.at ?? null,
    error: problem?.key === key ? problem.text : null,
    refreshing,
    loadingMore,
    refresh: async () => {
      setRefreshing(true);
      await load("start");
      setRefreshing(false);
    },
    more: () => {
      if (loadingMore || refreshing || !loaded || loaded.next === null || problem) return;
      setLoadingMore(true);
      void load("next").finally(() => setLoadingMore(false));
    },
  };
}
