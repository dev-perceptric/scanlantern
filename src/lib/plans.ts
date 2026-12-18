export const SCHEDULES = ["off", "once", "daily", "weekly", "monthly", "quarterly"] as const;
export type Schedule = (typeof SCHEDULES)[number];

/** Repeating schedules, most often first. */
export const REPEATING: readonly Schedule[] = ["daily", "weekly", "monthly", "quarterly"];

import type { ChannelKind } from "./alert-types";

export const PLAN_IDS = ["free", "starter", "pro", "msp"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

/** How many ports a scan checks: the 1,000 most used TCP ports, or every TCP port plus common UDP services. */
export type PortDepth = "top" | "full";

export interface Plan {
  readonly name: string;
  readonly priceMonthly: number;
  readonly maxTargets: number;
  readonly schedules: readonly Schedule[];
  readonly ports: PortDepth;
  /** Whether the opt-in scans that send attacks (website attack scan, API scan) are included. */
  readonly attack: boolean;
  /** Whether scans can log in to targets (headers, cookies or a login form). */
  readonly login: boolean;
  /** Whether the OpenVAS network vulnerability scan runs. */
  readonly openvas: boolean;
  /** How many internal agents the workspace can run. */
  readonly agents: number;
  /** Whether Nessus results can be imported, from a file or a connected account. */
  readonly nessus: boolean;
  /** How many report schedules the workspace can keep. */
  readonly reportSchedules: number;
  /** Whether reports and report emails can carry the workspace's own name, logo and color. */
  readonly whiteLabel: boolean;
  /** Where alerts can go. */
  readonly alertKinds: readonly ChannelKind[];
  /** How many alert channels the workspace can keep. */
  readonly alertChannels: number;
  /** How many people can be in one workspace, counting open invites. */
  readonly seats: number;
  /** How many client workspaces an MSP workspace can hold. */
  readonly clients: number;
  /** Whether the public API can be used. */
  readonly api: boolean;
  /** How many files can be scanned each calendar month (UTC), in the app and by API together. */
  readonly fileScans: number;
  /** Whether the workspace can make SOC 2 evidence packs. */
  readonly evidence: boolean;
  /** Whether findings can sync to Jira, Linear or GitHub Issues. */
  readonly tickets: boolean;
  /** The largest file a scan takes, in MB. */
  readonly fileMb: number;
}

const FREE_TARGETS = 1;
const STARTER_TARGETS = 10;
const PRO_TARGETS = 50;
const MSP_TARGETS = 100;
const STARTER_AGENTS = 1;
const PRO_AGENTS = 5;
const MSP_AGENTS = 25;
const STARTER_PRICE = 39;
const PRO_PRICE = 129;
const MSP_PRICE = 299;
const STARTER_REPORTS = 3;
const PRO_REPORTS = 20;
const MSP_REPORTS = 200;
const FREE_CHANNELS = 2;
const STARTER_CHANNELS = 10;
const PRO_CHANNELS = 25;
const MSP_CHANNELS = 100;
const FREE_SEATS = 1;
const STARTER_SEATS = 3;
const PRO_SEATS = 10;
const MSP_SEATS = 50;
const MSP_CLIENTS = 100;
const FREE_FILE_SCANS = 100;
const STARTER_FILE_SCANS = 5_000;
const PRO_FILE_SCANS = 25_000;
const MSP_FILE_SCANS = 100_000;
const FREE_FILE_MB = 10;
const PAID_FILE_MB = 2048;
const EMAIL_ONLY: readonly ChannelKind[] = ["email"];
const CHAT_KINDS: readonly ChannelKind[] = ["email", "slack", "teams"];
const ALL_KINDS: readonly ChannelKind[] = ["email", "slack", "teams", "webhook"];

export const PLANS: Readonly<Record<PlanId, Plan>> = {
  free: { name: "Free", priceMonthly: 0, maxTargets: FREE_TARGETS, schedules: ["off", "once", "monthly", "quarterly"], ports: "top", attack: false, login: false, openvas: false, agents: 0, nessus: false, reportSchedules: 0, whiteLabel: false, alertKinds: EMAIL_ONLY, alertChannels: FREE_CHANNELS, seats: FREE_SEATS, clients: 0, api: false, fileScans: FREE_FILE_SCANS, fileMb: FREE_FILE_MB, evidence: false, tickets: false },
  starter: { name: "Starter", priceMonthly: STARTER_PRICE, maxTargets: STARTER_TARGETS, schedules: ["off", "once", "weekly", "monthly", "quarterly"], ports: "full", attack: true, login: true, openvas: true, agents: STARTER_AGENTS, nessus: true, reportSchedules: STARTER_REPORTS, whiteLabel: false, alertKinds: CHAT_KINDS, alertChannels: STARTER_CHANNELS, seats: STARTER_SEATS, clients: 0, api: true, fileScans: STARTER_FILE_SCANS, fileMb: PAID_FILE_MB, evidence: true, tickets: true },
  pro: { name: "Pro", priceMonthly: PRO_PRICE, maxTargets: PRO_TARGETS, schedules: SCHEDULES, ports: "full", attack: true, login: true, openvas: true, agents: PRO_AGENTS, nessus: true, reportSchedules: PRO_REPORTS, whiteLabel: false, alertKinds: ALL_KINDS, alertChannels: PRO_CHANNELS, seats: PRO_SEATS, clients: 0, api: true, fileScans: PRO_FILE_SCANS, fileMb: PAID_FILE_MB, evidence: true, tickets: true },
  msp: { name: "MSP", priceMonthly: MSP_PRICE, maxTargets: MSP_TARGETS, schedules: SCHEDULES, ports: "full", attack: true, login: true, openvas: true, agents: MSP_AGENTS, nessus: true, reportSchedules: MSP_REPORTS, whiteLabel: true, alertKinds: ALL_KINDS, alertChannels: MSP_CHANNELS, seats: MSP_SEATS, clients: MSP_CLIENTS, api: true, fileScans: MSP_FILE_SCANS, fileMb: PAID_FILE_MB, evidence: true, tickets: true },
};

export const planFor = (id: string): Plan => PLANS[(PLAN_IDS as readonly string[]).includes(id) ? (id as PlanId) : "free"]; // guarded by the includes check

export const PORT_DEPTH_LABEL: Readonly<Record<PortDepth, string>> = {
  top: "Top 1,000 TCP",
  full: "All 65,535 TCP + UDP",
};

export const SCHEDULE_LABEL: Readonly<Record<Schedule, string>> = {
  off: "Off", once: "Once", daily: "Every day", weekly: "Every week", monthly: "Every month", quarterly: "Every 3 months",
};

/** The most often a plan can scan on its own, or undefined when it can't repeat scans. */
export const fastestSchedule = (plan: Plan): Schedule | undefined => REPEATING.find((schedule) => plan.schedules.includes(schedule));

export const isSchedule = (value: string): value is Schedule => (SCHEDULES as readonly string[]).includes(value);

const MB_PER_GB = 1024;

/** A plan's file size limit in words, like "10 MB" or "2 GB". */
export const fileSizeLabel = (mb: number): string => (mb >= MB_PER_GB ? `${mb / MB_PER_GB} GB` : `${mb} MB`);
