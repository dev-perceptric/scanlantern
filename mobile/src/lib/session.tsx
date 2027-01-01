// Who is logged in, which workspace they picked, and the last answers from the server. Findings stay in memory and are never written to the phone.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { ApiError, createApi, type Api } from "./api";
import { SITE } from "./config";
import { readValue, saveValue } from "./storage";
import type { FindingStatus, LoginReply, Me, Severity, Workspace } from "./types";

export interface Cached {
  readonly data: unknown;
  readonly at: number;
}

export interface FindingFilters {
  readonly status: FindingStatus;
  readonly severity: Severity | null;
  readonly target: { readonly id: string; readonly host: string } | null;
}

const ALL_OPEN: FindingFilters = { status: "open", severity: null, target: null };

interface Session {
  readonly loggedIn: boolean;
  /** Set after the password, while the two-factor code is missing. */
  readonly pendingToken: string | null;
  /** Shown on the login screen, for example after the login ended elsewhere. */
  readonly loginNotice: string | null;
  readonly me: Me | null;
  readonly meError: string | null;
  readonly workspace: Workspace | null;
  readonly online: boolean;
  /** Whether buttons that change something should work. */
  readonly canEdit: boolean;
  readonly filters: FindingFilters;
  readonly cache: Map<string, Cached>;
  readonly api: Api;
  readonly logIn: (email: string, password: string) => Promise<"done" | "code">;
  readonly sendCode: (code: string) => Promise<void>;
  readonly cancelCode: () => void;
  readonly logOut: () => Promise<void>;
  readonly refreshMe: () => Promise<void>;
  readonly pickWorkspace: (id: string) => void;
  readonly setFilters: (filters: Partial<FindingFilters>) => void;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { readonly children: ReactNode }): ReactNode {
  const [token, setToken] = useState<string | null>(() => readValue("token"));
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [meError, setMeError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(() => readValue("workspace"));
  const [online, setOnline] = useState(true);
  const [filters, setFilterState] = useState<FindingFilters>(ALL_OPEN);
  const cache = useRef(new Map<string, Cached>()).current;

  const workspace = me?.workspaces.find((item) => item.id === picked) ?? me?.workspaces[0] ?? null;

  // The api function reads these when it is called, so it never holds an old token or workspace.
  const live = useRef({ token, workspaceId: workspace?.id ?? null });
  live.current = { token, workspaceId: workspace?.id ?? null };

  const forget = useCallback(
    (notice: string | null) => {
      saveValue("token", null);
      saveValue("workspace", null);
      cache.clear();
      live.current = { token: null, workspaceId: null };
      setToken(null);
      setPendingToken(null);
      setPicked(null);
      setMe(null);
      setMeError(null);
      setFilterState(ALL_OPEN);
      setLoginNotice(notice);
    },
    [cache],
  );

  const api = useMemo<Api>(() => {
    const call = createApi({
      baseUrl: SITE,
      fetch: (...args) => fetch(...args),
      token: () => live.current.token,
      workspaceId: () => live.current.workspaceId,
      onLoggedOut: () => forget("Please log in again."),
    });
    return async <T,>(path: string, options?: Parameters<Api>[1]): Promise<T> => {
      try {
        const answer = await call<T>(path, options);
        setOnline(true);
        return answer;
      } catch (error) {
        setOnline(!(error instanceof ApiError && error.offline));
        throw error;
      }
    };
  }, [forget]);

  const refreshMe = useCallback(async () => {
    const asked = live.current.token;
    if (!asked) return;
    try {
      const answer = await api<Me>("/me");
      if (live.current.token !== asked) return; // logged out, or in as someone else, while this was on its way
      setMe(answer);
      setMeError(null);
    } catch (error) {
      if (live.current.token === asked) setMeError(error instanceof Error ? error.message : "Something went wrong.");
    }
  }, [api]);

  useEffect(() => {
    if (!token) return undefined;
    void refreshMe();
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshMe();
    });
    return () => watching.remove();
  }, [token, refreshMe]);

  const keepToken = useCallback((next: string) => {
    saveValue("token", next);
    setPendingToken(null);
    setLoginNotice(null);
    setToken(next);
  }, []);

  const value = useMemo<Session>(
    () => ({
      loggedIn: token !== null,
      pendingToken,
      loginNotice,
      me,
      meError,
      workspace,
      online,
      canEdit: online && (workspace?.can_edit ?? false),
      filters,
      cache,
      api,
      logIn: async (email, password) => {
        const reply = await api<LoginReply>("/session", { method: "POST", body: { email, password } });
        if (reply.needs_code) {
          setPendingToken(reply.token);
          return "code";
        }
        keepToken(reply.token);
        return "done";
      },
      sendCode: async (code) => {
        if (!pendingToken) return;
        keepToken((await api<LoginReply>("/session/2fa", { method: "POST", body: { code }, token: pendingToken })).token);
      },
      cancelCode: () => setPendingToken(null),
      logOut: async () => {
        // The phone forgets the login even when the server can't be told, for example offline.
        await api("/session", { method: "DELETE" }).catch(() => undefined);
        forget(null);
      },
      refreshMe,
      pickWorkspace: (id) => {
        saveValue("workspace", id);
        setPicked(id);
        setFilterState(ALL_OPEN);
      },
      setFilters: (change) => setFilterState((now) => ({ ...now, ...change })),
    }),
    [token, pendingToken, loginNotice, me, meError, workspace, online, filters, cache, api, keepToken, forget, refreshMe],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession needs a SessionProvider above it.");
  return value;
}
