const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "ScanLantern <alerts@mail.scanlantern.com>";

export interface Attachment {
  readonly filename: string;
  /** The file, base64 encoded. */
  readonly content: string;
}

export interface Email {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
  /** Shown as the sender's name, in place of ScanLantern. The address stays ours. */
  readonly fromName?: string;
  readonly attachments?: readonly Attachment[];
}

/** A white-label look for an email: the workspace's name and color, with or without ScanLantern's footer. */
export interface EmailBrand {
  readonly name: string;
  readonly color: string;
  readonly hideUs: boolean;
}

/** A branded email: a heading, a few short paragraphs or list lines, and one button. */
export interface Message {
  readonly to: string;
  readonly subject: string;
  readonly heading: string;
  readonly lines: readonly string[];
  readonly action?: { readonly label: string; readonly url: string };
  /** A small line under the button, like why they got the email. */
  readonly footnote?: string;
  readonly brand?: EmailBrand;
  readonly attachments?: readonly Attachment[];
}

const MAX_FROM_NAME = 60;
/** Characters that would break or fake the From header. */
const UNSAFE_NAME = [..."<>\"\\,;:@\r\n"];

/** The From header with a different display name, keeping our sending address. */
export function fromWithName(name: string, from: string = process.env.EMAIL_FROM ?? DEFAULT_FROM): string {
  const open = from.lastIndexOf("<");
  const address = open >= 0 ? from.slice(open + 1, from.lastIndexOf(">") > open ? from.lastIndexOf(">") : undefined).trim() : from.trim();
  const clean = [...name].filter((char) => !UNSAFE_NAME.includes(char)).join("").trim().slice(0, MAX_FROM_NAME);
  return clean ? `${clean} <${address}>` : from;
}

/** Sends through Resend when RESEND_API_KEY is set. Without a key the email is written to the log, so nothing breaks before email is set up. */
export async function sendEmail(email: Email): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    const files = email.attachments?.map((file) => file.filename).join(", ");
    console.log(`[email not sent: no RESEND_API_KEY] to=${email.to} subject=${email.subject}${email.fromName ? ` from=${email.fromName}` : ""}${files ? ` files=${files}` : ""}\n${email.text}`);
    return false;
  }
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: email.fromName ? fromWithName(email.fromName) : (process.env.EMAIL_FROM ?? DEFAULT_FROM),
        to: [email.to],
        subject: email.subject,
        text: email.text,
        html: email.html,
        attachments: email.attachments?.length ? email.attachments : undefined,
      }),
    });
    if (!res.ok) console.error(`[email failed] ${res.status} ${await res.text()}`);
    return res.ok;
  } catch (error) {
    console.error(`[email failed] ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string): string => [...text].map((char) => ESCAPES[char] ?? char).join("");

const LIST_MARK = "- ";
const OUR_BRAND: EmailBrand = { name: "ScanLantern", color: "#ffc857", hideUs: false };

/** Paragraphs become <p>; runs of lines that start with "- " become one list. */
function bodyHtml(lines: readonly string[]): string {
  const blocks = lines.filter(Boolean).reduce<readonly (string | readonly string[])[]>((acc, line) => {
    if (!line.startsWith(LIST_MARK)) return [...acc, line];
    const last = acc.at(-1);
    const item = line.slice(LIST_MARK.length);
    return Array.isArray(last) ? [...acc.slice(0, -1), [...last, item]] : [...acc, [item]];
  }, []);
  return blocks
    .map((block) =>
      typeof block === "string"
        ? `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#3a4558">${escapeHtml(block)}</p>`
        : `<ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:24px;color:#3a4558">${block.map((item) => `<li style="margin:0 0 6px">${escapeHtml(item)}</li>`).join("")}</ul>`,
    )
    .join("");
}

/** The HTML for a branded email. Inline styles only, because email apps drop style sheets. Always light, since most email apps are. */
export function renderMessage(message: Message): string {
  const button = message.action
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(message.action.url)}" style="display:inline-block;background:#ffc857;color:#1a1305;font-weight:700;font-size:15px;text-decoration:none;padding:12px 20px;border-radius:8px">${escapeHtml(message.action.label)}</a></p>`
    : "";
  const footnote = message.footnote ? `<p style="margin:24px 0 0;font-size:13px;line-height:20px;color:#6b7588">${escapeHtml(message.footnote)}</p>` : "";
  const brand = message.brand ?? OUR_BRAND;
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f1f3f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f8;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 16px;font-size:16px;font-weight:800;color:#0e1525"><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${escapeHtml(brand.color)};margin-right:8px"></span>${escapeHtml(brand.name)}</td></tr>
<tr><td style="background:#ffffff;border:1px solid #dde2eb;border-radius:14px;padding:32px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:28px;color:#0e1525">${escapeHtml(message.heading)}</h1>
${bodyHtml(message.lines)}${button}${footnote}
</td></tr>
${brand.hideUs ? "" : `<tr><td style="padding:16px 4px 0;font-size:12px;line-height:18px;color:#8a93a5">ScanLantern finds the security holes on your websites and servers. ${escapeHtml(appUrl(""))}</td></tr>`}
</table></td></tr></table></body></html>`;
}

/** The plain-text twin of a branded email, for email apps that don't show HTML. */
export function messageText(message: Message): string {
  const action = message.action ? ["", `${message.action.label}: ${message.action.url}`] : [];
  const footnote = message.footnote ? ["", message.footnote] : [];
  const body = message.lines.filter(Boolean).reduce((acc, line) => {
    const tight = line.startsWith(LIST_MARK) && acc.split("\n").at(-1)?.startsWith(LIST_MARK);
    return `${acc}${tight ? "\n" : "\n\n"}${line}`;
  }, message.heading);
  return [body, ...action, ...footnote].join("\n");
}

export const sendMessage = (message: Message): Promise<boolean> =>
  sendEmail({
    to: message.to,
    subject: message.subject,
    text: messageText(message),
    html: renderMessage(message),
    fromName: message.brand && message.brand.name !== OUR_BRAND.name ? message.brand.name : undefined,
    attachments: message.attachments,
  });

export const appUrl = (path: string): string => `${process.env.APP_URL ?? "http://localhost:3000"}${path}`;
