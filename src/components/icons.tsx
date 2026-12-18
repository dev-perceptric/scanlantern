// One place for the icons the app uses, so the same idea always gets the same picture.
import {
  CreditCard,
  Send,
  Scale,
  Activity,
  BellRing,
  Building2,
  Users,
  Braces,
  FileCheck2,
  Ticket,
  FileScan,
  Calendar,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleX,
  Clock,
  Cpu,
  FileText,
  Globe,
  Info,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  Mail,
  Network,
  OctagonAlert,
  Play,
  Radar,
  RefreshCw,
  ScanSearch,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Telescope,
  TriangleAlert,
  Upload,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import type { FindingStatus, Severity } from "@/lib/findings";
import type { StepName } from "@/lib/scans";

export type { LucideIcon };

/** One shape per severity, so it reads without color too. */
export const SEVERITY_ICON: Readonly<Record<Severity, LucideIcon>> = {
  critical: OctagonAlert,
  high: TriangleAlert,
  medium: CircleAlert,
  low: CircleDot,
  info: Info,
};

export const STATUS_ICON: Readonly<Record<FindingStatus, LucideIcon>> = {
  open: CircleDashed,
  accepted: ShieldCheck,
  false_positive: CircleX,
  fixed: CircleCheck,
};

export const SCAN_STATE_ICON: Readonly<Record<string, LucideIcon>> = {
  queued: Clock,
  running: LoaderCircle,
  pending: Clock,
  done: CircleCheck,
  failed: CircleX,
  skipped: CircleDashed,
  canceled: CircleDashed,
};

export const STEP_ICON: Readonly<Record<StepName, LucideIcon>> = {
  subdomains: Telescope,
  email: Mail,
  headers: Globe,
  zap: ScanSearch,
  ports: Waypoints,
  ssl: KeyRound,
  nuclei: ShieldAlert,
  openvas: Server,
  attack: Swords,
  api: Braces,
  agent: Cpu,
  nessus: Upload,
};

export const TRIGGER_ICON: Readonly<Record<string, LucideIcon>> = {
  manual: Play,
  schedule: CalendarClock,
  verify: ShieldCheck,
  rescan: RefreshCw,
  import: Upload,
};

/** Side nav, grouped by job: the daily four first, then reports, automation, other sources and account. A group without a heading shows none. */
export const NAV_GROUPS: readonly { readonly heading: string; readonly items: readonly { readonly href: string; readonly label: string; readonly icon: LucideIcon }[] }[] = [
  {
    heading: "",
    items: [
      { href: "/app", label: "Overview", icon: LayoutDashboard },
      { href: "/app/findings", label: "Findings", icon: ListChecks },
      { href: "/app/targets", label: "Targets", icon: Globe },
      { href: "/app/scans", label: "Scans", icon: Radar },
    ],
  },
  {
    heading: "Reports",
    items: [
      { href: "/app/report", label: "Live report", icon: FileText },
      { href: "/app/reports", label: "Report emails", icon: Send },
      { href: "/app/evidence", label: "SOC 2 evidence", icon: FileCheck2 },
    ],
  },
  {
    heading: "Automate",
    items: [
      { href: "/app/schedules", label: "Schedules", icon: Calendar },
      { href: "/app/alerts", label: "Alerts", icon: BellRing },
      { href: "/app/integrations", label: "Ticket sync", icon: Ticket },
      { href: "/app/rules", label: "Risk rules", icon: Scale },
    ],
  },
  {
    heading: "More ways to scan",
    items: [
      { href: "/app/agents", label: "Internal agents", icon: Network },
      { href: "/app/nessus", label: "Nessus import", icon: Upload },
      { href: "/app/files", label: "File scan", icon: FileScan },
    ],
  },
  {
    heading: "Account",
    items: [
      { href: "/app/clients", label: "Clients", icon: Building2 },
      { href: "/app/team", label: "Team", icon: Users },
      { href: "/app/api", label: "API", icon: Braces },
      { href: "/app/settings", label: "Settings", icon: Settings },
      { href: "/app/billing", label: "Billing", icon: CreditCard },
    ],
  },
];

/** The nav label for a path, for the phone menu button. */
export const navLabelFor = (pathname: string): string =>
  NAV_GROUPS.flatMap((group) => group.items).filter((item) => pathname === item.href || (item.href !== "/app" && pathname.startsWith(`${item.href}/`)))[0]?.label ?? "Menu";

/** Page header icons, by page. */
export const PAGE_ICON = {
  overview: LayoutDashboard,
  findings: ListChecks,
  report: FileText,
  targets: Globe,
  agents: Network,
  nessus: Upload,
  scans: Radar,
  schedules: Calendar,
  settings: Settings,
  billing: CreditCard,
  rules: Scale,
  reports: Send,
  alerts: BellRing,
  team: Users,
  clients: Building2,
  api: Braces,
  files: FileScan,
  evidence: FileCheck2,
  integrations: Ticket,
  activity: Activity,
} as const satisfies Readonly<Record<string, LucideIcon>>;
