import { requireNativeModule } from "expo";
import type { ScanKit } from "./src/types";

export type { Language, PdfRequest, ReadResult, RenderRequest, ScanKit } from "./src/types";
export const scanKit = requireNativeModule<ScanKit>("ScanKit");
