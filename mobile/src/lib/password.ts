const MIN = 8;
/** PDF files of this kind take at most 32 plain characters. */
const MAX = 32;

/** What is wrong with a PDF password, or null when it is fine. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN) return `Use at least ${MIN} characters.`;
  if (password.length > MAX) return `Use at most ${MAX} characters. Longer ones don't work in every PDF app.`;
  return /^[\x20-\x7e]+$/.test(password) ? null : "Use plain letters, numbers and symbols. Accents don't work in every PDF app.";
}
