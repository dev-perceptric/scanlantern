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
}
