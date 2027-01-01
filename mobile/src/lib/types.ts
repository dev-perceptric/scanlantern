// What a scan is made of. Boxes are 0 to 1 from the top left of the page, so they fit any size.

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface Word extends Box {
  readonly text: string;
  /** Words with the same number sit on the same line. */
  readonly line: number;
}

export const FILTERS = ["clean", "original", "gray", "ink"] as const;
export type Filter = (typeof FILTERS)[number];

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A drawn signature: where it sits on the page, and its strokes inside that box. */
export interface Signature {
  readonly box: Box;
  readonly strokes: readonly (readonly Point[])[];
}

export interface Page {
  readonly id: string;
  /** The straightened picture, before any edit. Never shared. Sync copies it only to the person's own iCloud. */
  readonly source: string;
  /** What you see and share: filter, black boxes and signature burned in. */
  readonly picture: string;
  readonly width: number;
  readonly height: number;
  readonly filter: Filter;
  readonly marks: readonly Box[];
  readonly signature: Signature | null;
  readonly words: readonly Word[];
  readonly codes: readonly PageCode[];
  /** When this page last changed, was deleted or came back. */
  readonly changedAt: number;
  /** Earlier pictures of this page. They show whether another phone's version is older, or a separate edit. */
  readonly was: readonly string[];
}

/** A page someone deleted. It can come back for a while. */
export interface DeletedPage extends Page {
  readonly deletedAt: number;
  /** Where it was in the scan. */
  readonly place: number;
  /** True for the other version of a page that two phones changed at the same time. */
  readonly version?: boolean;
}

export interface Code {
  readonly value: string;
  /** Such as "qr" or "ean13". */
  readonly format: string;
}

/** A code and its place on the page. */
export interface PageCode extends Code, Box {}

export const KINDS = ["document", "id", "receipt", "card", "code"] as const;
export type Kind = (typeof KINDS)[number];

/** What a receipt says. Anything the app couldn't read is null. */
export interface Receipt {
  /** Such as "2026-12-05". */
  readonly date: string | null;
  /** Below zero for a refund. */
  readonly total: number | null;
  /** Such as "USD". */
  readonly currency: string | null;
  /** The person said this one isn't a copy of another receipt. */
  readonly counted?: boolean;
}

/** The parts of a scan that can change on their own. */
export const PARTS = ["title", "kind", "receipt", "deletedAt", "order"] as const;
export type Part = (typeof PARTS)[number];

export interface Scan {
  readonly id: string;
  readonly kind: Kind;
  readonly title: string;
  /** True once the person typed the name. Otherwise it follows what's on the pages. */
  readonly named: boolean;
  readonly createdAt: number;
  readonly changedAt: number;
  /** When each part changed, so edits from two phones can be put together. */
  readonly stamps: Readonly<Partial<Record<Part, number>>>;
  /** When it was deleted, or null. */
  readonly deletedAt: number | null;
  readonly pages: readonly Page[];
  readonly deletedPages: readonly DeletedPage[];
  /** Ids of pages that are gone for good, so an older copy can't bring them back. */
  readonly gonePages: readonly string[];
  /** Codes read with the live camera. Codes on paper belong to their page. */
  readonly codes: readonly Code[];
  /** Kept when the kind changes, so changing it back loses nothing. */
  readonly receipt: Receipt | null;
}
