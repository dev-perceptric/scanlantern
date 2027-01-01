// The ways into the app from outside it: shortcuts, Siri, the widget, iPhone search, and files from other apps.
export type Door =
  | { readonly type: "add"; readonly from: "camera" | "photos" }
  | { readonly type: "codes" }
  | { readonly type: "file"; readonly uri: string }
  | { readonly type: "scan"; readonly id: string };

/** What the phone asked for, or null when it makes no sense. */
export function doorFrom(text: string): Door | null {
  if (text === "camera" || text === "photos") return { type: "add", from: text };
  if (text === "codes") return { type: "codes" };
  if (/^file:\/\//.test(text)) return { type: "file", uri: text };
  const id = /^scan:([\w-]+)$/.exec(text)?.[1];
  return id ? { type: "scan", id } : null;
}
