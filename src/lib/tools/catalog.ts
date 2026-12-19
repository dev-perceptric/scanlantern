/** The free public tools. Each has its own page at /tools/<id>, with text for search engines under the form. */
export const TOOL_IDS = ["ssl-checker", "email-security", "security-headers"] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export const isToolId = (value: string): value is ToolId => (TOOL_IDS as readonly string[]).includes(value);

export interface ToolCheck {
  readonly name: string;
  readonly text: string;
}

export interface ToolFaq {
  readonly q: string;
  readonly a: string;
}

export interface ToolInfo {
  readonly id: ToolId;
  readonly name: string;
  /** The page's <title>, written for search. */
  readonly seoTitle: string;
  readonly description: string;
  readonly headline: string;
  readonly lead: string;
  readonly placeholder: string;
  readonly checks: readonly ToolCheck[];
  readonly faq: readonly ToolFaq[];
}

export const TOOLS: Readonly<Record<ToolId, ToolInfo>> = {
  "ssl-checker": {
    id: "ssl-checker",
    name: "SSL checker",
    seoTitle: "Free SSL checker: certificate, expiry, chain and TLS versions",
    description: "Check any website's SSL certificate for free. See who issued it, when it expires, whether browsers trust it, which TLS versions are on and whether weak ciphers are allowed.",
    headline: "Check any site's SSL certificate.",
    lead: "See who issued it, when it runs out, whether browsers trust it, and which old protocols are still on.",
    placeholder: "example.com",
    checks: [
      { name: "Certificate names", text: "The names the certificate covers, and whether the one you typed is among them. A mismatch makes browsers show a full-page warning." },
      { name: "Expiry", text: "The date the certificate runs out and how many days are left. We flag anything under 30 days." },
      { name: "Browser trust", text: "Whether the certificate chains up to a root that browsers trust. A missing middle certificate is the most common reason this fails." },
      { name: "Chain", text: "Each certificate from your site's up to the root, so you can see which one is missing." },
      { name: "TLS versions", text: "We try TLS 1.0, 1.1, 1.2 and 1.3 one at a time. 1.0 and 1.1 are retired and fail PCI DSS." },
      { name: "Weak ciphers", text: "We offer only broken ciphers (3DES, RC4, NULL, EXPORT). If the server accepts one, we show which." },
    ],
    faq: [
      { q: "Is this check safe to run on any site?", a: "Yes. It makes a few normal TLS connections, the same as a browser opening the page. It sends no attacks." },
      { q: "Why does it say browsers don't trust my certificate?", a: "Most often the server sends only its own certificate and leaves out the middle one. Install the full chain file your provider gives you, often called fullchain.pem." },
      { q: "Do I need to turn off TLS 1.0 and 1.1?", a: "Yes. All major browsers dropped them, and PCI DSS and most security reviews fail sites that still allow them. Allow only TLS 1.2 and 1.3." },
      { q: "How often should I check my certificate?", a: "Certificates now last 90 days or less, so a renewal that breaks can take your site down fast. A ScanLantern account checks it on a schedule and emails you before it runs out." },
    ],
  },
  "email-security": {
    id: "email-security",
    name: "Email security check",
    seoTitle: "Free SPF, DKIM and DMARC checker for any domain",
    description: "Check a domain's email security for free: SPF, DKIM on common selectors, DMARC policy, MX records, MTA-STS and TLS reporting. See what to fix so no one can send email as you.",
    headline: "Can someone send email as you?",
    lead: "Check SPF, DKIM, DMARC, MX, MTA-STS and TLS reporting for any domain in a few seconds.",
    placeholder: "yourcompany.com",
    checks: [
      { name: "SPF", text: "The list of servers allowed to send mail for your domain. We flag a missing record, two records, and endings like +all that let anyone send." },
      { name: "DMARC", text: "Tells mail providers what to do with mail that fails SPF and DKIM. A policy of none only watches. Quarantine or reject actually blocks fakes." },
      { name: "DKIM", text: "A signature on each email. Keys can't be listed, so we try the selectors Google, Microsoft, Zoho, Proton, Mailchimp and others use." },
      { name: "MX", text: "The mail servers that receive email for the domain, in priority order." },
      { name: "MTA-STS", text: "Makes other mail servers deliver to you only over a checked, encrypted connection. We read the policy file and its mode." },
      { name: "TLS reporting", text: "A record that asks other servers to send you reports when encrypted delivery fails." },
    ],
    faq: [
      { q: "What's the difference between SPF, DKIM and DMARC?", a: "SPF lists who may send for you. DKIM signs each message. DMARC tells receivers what to do when a message fails both, and sends you reports." },
      { q: "Why does it say DKIM wasn't found when I have it?", a: "DKIM keys sit under a selector name only your mail service knows. We try the common ones. If yours uses its own, the key is fine and you can ignore this line." },
      { q: "What DMARC policy should I use?", a: "Start with p=none and a reporting address to see who sends for you. Once your real senders pass, move to p=quarantine, then p=reject." },
      { q: "My domain doesn't send email. Do I still need this?", a: "Yes. Anyone can fake mail from a domain with no SPF or DMARC. Publish v=spf1 -all and a DMARC record with p=reject to block it." },
    ],
  },
  "security-headers": {
    id: "security-headers",
    name: "Security headers check",
    seoTitle: "Free security headers checker: HSTS, CSP, X-Frame-Options and more",
    description: "Check any website's HTTP security headers for free and get a grade. See HSTS, Content-Security-Policy, X-Frame-Options, X-Content-Type-Options, Referrer-Policy and what to add.",
    headline: "Grade any site's security headers.",
    lead: "See which protective headers a site sends, which are missing, and the exact line to add.",
    placeholder: "example.com",
    checks: [
      { name: "HTTPS and redirect", text: "Whether the site answers on HTTPS, and whether the plain HTTP address sends visitors there." },
      { name: "Strict-Transport-Security", text: "Tells browsers to always use HTTPS for your site, so no one can downgrade a visitor to plain HTTP." },
      { name: "Content-Security-Policy", text: "Limits where scripts can load from. It is the strongest guard against cross-site scripting." },
      { name: "X-Frame-Options", text: "Stops other sites from showing your pages inside a frame to trick clicks. A CSP frame-ancestors rule counts too." },
      { name: "X-Content-Type-Options", text: "Stops browsers from guessing file types, which attackers use to run uploads as scripts." },
      { name: "Referrer-Policy and Permissions-Policy", text: "Limit what your pages share with other sites and which browser features they can use." },
      { name: "Server and X-Powered-By", text: "Version numbers here tell attackers which known flaws to try. Hide them." },
    ],
    faq: [
      { q: "How is the grade worked out?", a: "Each missing header counts as a problem with a severity. The worst one sets the grade: A means nothing is missing, F means something critical is." },
      { q: "Is this check safe to run on any site?", a: "Yes. It loads the home page twice, once over HTTPS and once over HTTP, the same as a browser." },
      { q: "Where do I add these headers?", a: "In your web server (Nginx add_header, Apache Header set), your CDN (Cloudflare Transform Rules), or your app framework. Each problem in the result shows the line to add." },
      { q: "Will a Content-Security-Policy break my site?", a: "It can if it's too strict. Start with Content-Security-Policy-Report-Only to see what it would block, then switch it on." },
    ],
  },
};
