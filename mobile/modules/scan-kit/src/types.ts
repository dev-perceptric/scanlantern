// What the Swift module offers. Pictures and folders are file:// addresses.
import type { Box, Code, Filter, Signature, Word } from "../../../src/lib/types";

export interface ReadResult {
  readonly width: number;
  readonly height: number;
  readonly words: readonly Word[];
  readonly codes: readonly Code[];
}

export interface RenderRequest {
  readonly source: string;
  readonly output: string;
  readonly filter: Filter;
  readonly marks: readonly Box[];
  readonly signature: Signature | null;
}

export interface PdfRequest {
  readonly pages: readonly { readonly picture: string; readonly words: readonly Word[] }[];
  readonly output: string;
  readonly title: string;
  readonly password: string | null;
  readonly cards: boolean;
}

export interface ScanKit {
  readonly hasCamera: () => boolean;
  readonly scanPages: (folder: string) => Promise<readonly string[]>;
  readonly importPhoto: (source: string, output: string) => Promise<void>;
  readonly read: (source: string) => Promise<ReadResult>;
  readonly turnRight: (source: string, output: string) => Promise<void>;
  readonly render: (request: RenderRequest) => Promise<void>;
  readonly writePdf: (request: PdfRequest) => Promise<void>;
  readonly protectFolder: (folder: string) => void;
  /** False without an iCloud account, or with iCloud Drive turned off. */
  readonly cloudReady: () => Promise<boolean>;
  readonly cloudList: () => Promise<readonly string[]>;
  readonly cloudRead: (name: string) => Promise<string>;
  readonly cloudWrite: (name: string, text: string) => Promise<void>;
  readonly cloudPut: (source: string, name: string) => Promise<void>;
  /** Throws while iCloud is still downloading the file. */
  readonly cloudGet: (name: string, output: string) => Promise<void>;
  readonly cloudRemove: (names: readonly string[]) => Promise<void>;
  readonly cloudWatch: (on: boolean) => Promise<void>;
  readonly addListener: (event: "onCloudChange", listener: () => void) => { readonly remove: () => void };
}
