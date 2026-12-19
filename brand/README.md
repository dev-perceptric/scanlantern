ScanLantern scans the domains a company puts online and tells it what to fix first. The look is a lantern at night: an ink-navy ground (Night) or cool paper with white surfaces (Day), wide grotesque type, soft rounded panels, lucide line icons, and one warm lamp light that glows behind the thing that matters most on each screen.

## Voice

Write like a calm engineer talking to a busy owner. Plain words and exact numbers, in a warm and patient tone. Mix short and longer sentences so each point comes with its reason.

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

There are two themes. **Night** is dark ink-navy. **Day** is cool paper (`#f1f3f8`) with white cards. People pick Auto, Day or Night with the theme switch in the sidebar, the site header and the login pages. Auto follows the device. The choice is saved in `localStorage` under `sl-theme`, and a small script in `<head>` sets `data-theme` on `<html>` before the page paints, so there is no flash. Printing always uses Day.

**Ground and ramps.** `ground` is the page. `ground-deep` sits one step below it for the sidebar, hero bands, card heads and window bars. Raised surfaces come from the `bg-1` to `bg-7` ramp: `bg-7` is cards (white in Day), `bg-6` is shade fills, and `bg-5` to `bg-1` are hover, active and pressed fills. Lines are `line` and `line-strong`. Text comes from the `fg-1` to `fg-8` ramp.

- `fg-1` for titles and anything the eye should hit first.
- `fg-2` for strong body text.
- `fg-3` for body text.
- `fg-4` for labels, captions, table heads and resting icons.
- `fg-5` to `fg-8` are for lines and decoration only. They never carry text.

**The lamp.** `lamp` (#ffc857) is the brand and the only accent. Give it to the primary button, the current nav item, page icons and the featured card. `lamp-soft` is its tint for icon tiles and highlighted rows. When the lamp is text or a thin line, use `lamp-ink`, which turns brown in Day so it still passes.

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

**The glow.** `.sl-glow` paints a soft radial lamp light behind its box. Move it with `--glow-x` and `--glow-y`. `.sl-rings` adds faint rings around the same point, like light spreading from a lantern. Use them once per view: the landing hero, the login card, the health gauge, the top of each app page, empty states. The glow is hidden in print.

## Type

Two families, both free under the SIL Open Font License.

- **DINish** (variable, 300 to 900) for everything people read, set wide (`wdth` 118). Titles are 700, body is 400, labels are 650. Labels, buttons and nav are sentence case. There are no all-caps labels.
- **Ioskeley Mono** for machine data only: hosts, ports, IPs, tokens, commands and big counts. Mono text turns the width axis off.

Use the type styles by name: `display` (landing hero only), `title-1`, `title-2`, `title-3`, `grade`, `subtitle`, `body-l`, `body`, `small`, `label`, `code`. Keep body lines under 70 characters. Use tabular numbers in counts and tables.

## Space, size and shape

- Spacing runs on a 4px base with an 8px grid: `space-1` (4px) to `space-32` (128px). Card padding is `space-6` on phones and `space-8` from 700px up. Sections on marketing pages get `space-32`.
- Controls are `ui-height` (44px) tall, or `ui-compact` (32px) in tables and toolbars. The landing scan bar is `field-height`.
- Content tops out at `width-xxl` (928px). The smaller widths are fractions of it.
- Corners: `radius-xs` (3px) on tiny marks, `radius-s` (6px) on buttons and inputs, `radius-m` (10px) on icon tiles, code and notices, `radius-l` (14px) on cards and windows, `radius-xl` (20px) on the grade tile. Badges and chips are full pills.
- Edges are drawn with `contour`, a 1px ring. Hover raises it to `contour-strong`. Only windows, the login card and the featured plan get the `lift` shadow.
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

Icons come from **lucide-react**, drawn at 2px stroke in `currentColor`. Use them generously: every nav item, page title, section title, button, badge and chip gets one. The shared maps live in `src/components/icons.tsx`:

- `SEVERITY_ICON`: critical `OctagonAlert`, high `TriangleAlert`, medium `CircleAlert`, low `CircleDot`, info `Info`.
- `STATUS_ICON`, `SCAN_STATE_ICON`, `STEP_ICON` (one per scanner), `TRIGGER_ICON`, `PAGE_ICON` and `NAV_GROUPS`.

Sizes: 17px in buttons and section titles, 15px in chips and rows, 14px inline in text. Put a bigger icon in an `IconTile` (`.sl-icon-tile`, sizes s, m, l, tones default, lamp, the severities and ok). Page titles use a lamp tile.

The logo is `LanternMark`: a small lantern with a handle, a lamp body and a dark flame, followed by "ScanLantern" in DINish 800, wide, in `fg-1`.

## Components

All classes start with `sl-` and live in `brand/scanlantern.css`. React wrappers live in `src/components/ui.tsx`.

- **Button**: primary (lamp), shade, outline, ghost, icon-only, beam, compact. Icon first, then a verb.
- **Segmented** (`.sl-seg`): filter one list by one value, and the theme switch.
- **Sidebar** (`.sl-side-group`, `.sl-side-link`): grouped nav; the current item gets a lamp bar and a lamp icon.
- **IconTile**, **Chip**, **Notice** (info, lamp, ok, error), **Empty** (icon, glow and rings).
- **Field**: label, input, help, error, and the landing scan bar.
- **Command**: one copyable line with a copy button.
- **Window**: frames scanner output on marketing pages.
- **Card**: one topic per card; featured for the recommended plan.
- **Nav**: wordmark, links, one or two buttons.
- **FindingsTable**: findings, most severe first.
- **SeverityBadge**, **SeverityCounts**, **Grade**, **ScanSteps**, **Notice**: status at a glance.

## Using it in the app

This folder holds `scanlantern.css` and the fonts in `fonts/`. Load it once, let the theme script set `data-theme` on `<html>`, and build pages from the `sl-` classes, the Tailwind token utilities (`bg-bg-7`, `text-fg-3`, `border-line`) and the icon maps. Use token names in pages so a theme change reaches every screen.
