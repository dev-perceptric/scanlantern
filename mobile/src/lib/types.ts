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
}

export interface Code {
  readonly value: string;
  /** Such as "qr" or "ean13". */
  readonly format: string;
}

export const KINDS = ["document", "id", "receipt", "card", "code"] as const;
export type Kind = (typeof KINDS)[number];

/** What a receipt says. Anything the app couldn't read is null. */
export interface Receipt {
  /** Such as "2026-12-05". */
  readonly date: string | null;
  readonly total: number | null;
  /** Such as "USD". */
  readonly currency: string | null;
}

export interface Scan {
  readonly id: string;
  readonly kind: Kind;
  readonly title: string;
  readonly createdAt: number;
  /** When two phones disagree, the later change wins. */
  readonly changedAt: number;
  readonly pages: readonly Page[];
  readonly codes: readonly Code[];
  /** Kept when the kind changes, so changing it back loses nothing. */
  readonly receipt: Receipt | null;
}
