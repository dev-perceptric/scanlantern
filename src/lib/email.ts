const RESEND_URL = "https://api.resend.com/emails";

export interface Email {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
}

/** Sends through Resend when RESEND_API_KEY is set. Without a key the email is written to the log, so nothing breaks before email is set up. */
export async function sendEmail(email: Email): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.log(`[email not sent: no RESEND_API_KEY] to=${email.to} subject=${email.subject}\n${email.text}`);
    return false;
  }
  const res = await fetch(RESEND_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "ScanLantern <alerts@scanlantern.com>", to: [email.to], subject: email.subject, text: email.text, html: email.html }),
  });
  if (!res.ok) console.error(`[email failed] ${res.status} ${await res.text()}`);
  return res.ok;
}

export const appUrl = (path: string): string => `${process.env.APP_URL ?? "http://localhost:3000"}${path}`;
