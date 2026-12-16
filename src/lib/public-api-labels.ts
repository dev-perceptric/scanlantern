// API key access levels. Kept apart from the API code so pages in the browser can use them.
export const API_ACCESS = ["read", "write"] as const;
export type ApiAccess = (typeof API_ACCESS)[number];
export const isApiAccess = (value: string): value is ApiAccess => API_ACCESS.some((access) => access === value);
export const API_ACCESS_LABEL: Readonly<Record<ApiAccess, string>> = { read: "Read only", write: "Read and write" };
