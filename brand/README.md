ScanLantern scans the domains a company puts online and tells it what to fix first. The look is a dark workbench lit by one warm light: a warm near-black ground, wide grotesque type, mono labels in caps, thin contour lines, and the lamp yellow saved for the one thing that matters on each screen.

## Voice

Write like a calm engineer talking to a busy owner. Short sentences, plain words, exact numbers.

- Lead with what we found, then the fix. "Port 2375 is open to the internet. Close it or put it behind a firewall."
- Name the real thing: the host, the port, the header, the date. Put it in `code` style so it can be copied.
- Say how bad it is with the severity word. Skip fear words like "breach", "attack" or "hacked" unless a finding proves it.
- Buttons are verbs: "Start free scan", "Rescan now", "Mark fixed". The toast after an action uses the same verb: "Marked fixed."
- Errors say what went wrong and how to fix it. They never apologize.
- No exclamation marks, no emoji, no "simply" or "just".

| Do | Don't |
| --- | --- |
| 3 new findings on northwind.io | Uh oh! We found some problems |
| TLS certificate expires in 6 days | Your site may be at risk |
| Add the TXT record, wait 10 minutes, then check again | Verification failed. Please try again later |

## Color

Dark is the main theme. Light exists for reports, print and people who ask for it. Set the theme with `data-theme="dark"` or `data-theme="light"` on `<html>`.

**Ground and ramps.** `ground` is the page. `ground-deep` sits one step below it for header strips, card heads and the hero band. Raised surfaces come from the `bg-1` to `bg-7` ramp, which mixes ink into the ground: `bg-7` is the faintest lift (cards), `bg-6` is shade fills (buttons, bars, code), and `bg-5` to `bg-1` are hover, active and pressed fills. Text comes from the `fg-1` to `fg-8` ramp.

- `fg-1` for titles and anything the eye should hit first.
- `fg-2` for strong body text.
- `fg-3` for body text.
- `fg-4` for labels, captions and table heads. In light, text on `bg-6` uses `fg-3` instead.
- `fg-5` to `fg-8` are for lines and decoration only. They fail 4.5:1 and never carry text.

**The lamp.** `lamp` (#ffc857) is the brand. Give it to one thing per view: the primary button, the running scan bar, the featured card line. Text on a lamp fill is `on-signal`. When the lamp is text or a thin line, use `lamp-ink`, which turns brown in light so it still passes (5.2:1).

**Severity.** Each level has a text color and a fill.

| Level | Text token | Fill token | Use for |
| --- | --- | --- | --- |
| Critical | `critical` | `critical-fill` | Exposed admin panels, open databases, known exploited CVEs |
| High | `high` | `high-fill` | Expiring certs, weak TLS, risky open ports |
| Medium | `medium` | `medium-fill` | Missing email auth, weak headers |
| Low | `low` | `low-fill` | Hardening tips |
| Info | `info` | `info-fill` | Facts with no action |
| Fixed | `ok` | `ok-fill` | Fixed, passed, verified |

Fills are the same in both themes; text on any fill is `on-signal` (5:1 or better). Text colors change per theme so they pass 4.5:1 on `ground`, `bg-6` and `bg-7`. Always print the severity word next to its color.

`grid-line` draws the 8px grid behind hero bands (`.sl-grid-bg`). Keep it out from under paragraphs.

## Type

Two families, both free under the SIL Open Font License.

- **DINish** (variable, 300 to 900) for everything people read. Set it wide with `font-variation-settings: "wdth" 125` on `body`. Titles are 700, the grade letter is 800, body is 400, subtitles are 600.
- **Ioskeley Mono** (400, 600, 800) for labels, buttons, hosts, ports, headers and commands. Labels and buttons are caps at 12px with 0.01em tracking. Mono text turns the width axis off (`font-variation-settings: normal`).

Use the type styles by name: `display` (landing hero only), `title-1`, `title-2`, `title-3`, `grade`, `subtitle`, `body-l`, `body`, `small`, `label`, `label-strong`, `code`. Titles use tight leading (0.9 to 1.15) and negative tracking. Keep body lines under 70 characters (`width-l`). Use tabular numbers in counts and tables.

## Space, size and shape

- Spacing runs on a 4px base with an 8px grid: `space-1` (4px) to `space-32` (128px). Card padding is `space-6` on phones and `space-8` from 700px up. Sections on marketing pages get `space-32`.
- Controls are `ui-height` (48px) tall, or `ui-compact` (32px) in tables and toolbars. The landing scan bar is `field-height`.
- Content tops out at `width-xxl` (928px). The smaller widths are fractions of it.
- Corners: `radius-s` on buttons, inputs and badges; `radius-m` on code bars, windows and notices; `radius-l` on cards; `radius-xl` on the grade tile only.
- Edges are drawn with `contour`, a 1px ring in the `bg-6` color. Hover raises it to `contour-strong`. No drop shadows anywhere.
- Keyboard focus is `focus-ring`: a 2px ground gap, then a 2px lamp ring.
- Breakpoints: `bp-s` 700px, `bp-m` 900px, `bp-l` 1200px.

## Motion

Motion only answers something the person did.

- Hover in is instant (`dur-in`, 0s). Hover out eases over `dur-out` (0.125s, ease-out). Press is `dur-press`.
- Arrows in buttons nudge 2px right on hover.
- The beam button sweeps a lamp light around its border once per hover (`dur-beam`). One per page.
- A running scan step draws a 2px lamp bar that sweeps the bottom edge (`dur-sweep`). This is the only loop in the product.
- Under `prefers-reduced-motion`, all of it stops and the scan bar shows as a still line.

## Icons and logo

There is no icon set yet. Use words in mono caps, the `→` arrow from the mono font, and the square `.sl-dot` for severity. If icons are added later, draw them as 1.5px strokes on a 16px grid in `currentColor`.

There is no logo file yet. Until one is drawn, the wordmark is "ScanLantern" in DINish 800, wide, in `fg-1`, after a 12px lamp square with `radius-xs` corners (see Nav).

## Components

All classes start with `sl-` and live in `components/bundle.css`. Each needs only tokens.css and the fonts.

- **Button**: primary (lamp), shade, outline, beam, compact.
- **Segmented**: filter one list by one value.
- **Field**: label, input, help, error, and the landing scan bar.
- **Command**: one copyable line with a copy button.
- **Window**: frames scanner output on marketing pages.
- **Card**: one topic per card; featured for the recommended plan.
- **Nav**: wordmark, links, one or two buttons.
- **FindingsTable**: findings, most severe first.
- **SeverityBadge**, **SeverityCounts**, **Grade**, **ScanSteps**, **Notice**: status at a glance.

## Using it in the app

This folder holds `scanlantern.css` and the fonts in `fonts/`. Load it once, set `data-theme` on `<html>`, and build pages from the `sl-` classes and the tokens. Use token names in pages so a theme change reaches every screen.
