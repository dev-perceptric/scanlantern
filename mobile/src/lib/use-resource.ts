// Loads one path for the picked workspace, shows the last answer while a new one is on its way, and asks again when the screen comes back.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { ApiError } from "./api";
import { useSession } from "./session";

const NOT_FOUND = 404;

export interface Resource<T> {
  readonly data: T | null;
  /** When the data arrived. */
  readonly at: number | null;
  readonly error: string | null;
  readonly refreshing: boolean;
  readonly refresh: () => Promise<void>;
  /** Shows an answer that came back from a change, without asking again. */
  readonly replace: (data: T) => void;
}

interface Options<T> {
  /** Ask again this often while `while` says so and the screen is open. */
  readonly pollMs?: number;
  readonly while?: (data: T) => boolean;
}

export function useResource<T>(path: string, options: Options<T> = {}): Resource<T> {
  const { api, cache, workspace, refreshMe } = useSession();
  const key = `${workspace?.id ?? ""}:${path}`;
  const [, redraw] = useState(0);
  const [problem, setProblem] = useState<{ readonly key: string; readonly text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const newest = useRef(0);
  const focused = useRef(false);

  const load = useCallback(async () => {
    if (!workspace) return;
    newest.current += 1;
    const turn = newest.current;
    try {
      const data = await api<T>(path);
      if (turn !== newest.current) return; // a later request already answered
      cache.set(key, { data, at: Date.now() });
      setProblem(null);
      redraw((count) => count + 1);
    } catch (error) {
      if (turn !== newest.current) return;
      setProblem({ key, text: error instanceof Error ? error.message : "Something went wrong. Try again." });
      if (error instanceof ApiError && error.status === NOT_FOUND) void refreshMe(); // maybe removed from this workspace
    }
  }, [api, cache, key, path, refreshMe, workspace?.id]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      redraw((count) => count + 1); // a sheet on top may have put a newer answer in the cache
      void load();
      return () => {
        focused.current = false;
      };
    }, [load]),
  );

  const cached = cache.get(key);
  const data = (cached?.data ?? null) as T | null; // only load() and replace() write this key, both with a T

  const { pollMs, while: wanted } = options;
  const polling = Boolean(pollMs && data && wanted?.(data));
  useEffect(() => {
    if (!polling) return undefined;
    const timer = setInterval(() => {
      if (focused.current && AppState.currentState === "active") void load();
    }, pollMs);
    return () => clearInterval(timer);
  }, [polling, pollMs, load]);

  return {
    data,
    at: cached?.at ?? null,
    error: problem?.key === key ? problem.text : null,
    refreshing,
    refresh: async () => {
      setRefreshing(true);
      await load();
      setRefreshing(false);
    },
    replace: (next) => {
      newest.current += 1; // drops an older answer still on its way
      cache.set(key, { data: next, at: Date.now() });
      redraw((count) => count + 1);
    },
  };
}
