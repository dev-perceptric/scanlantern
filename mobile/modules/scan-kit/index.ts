import { requireNativeModule } from "expo";
import type { ScanKit } from "./src/types";

export type { Answer, HelperState, Language, Paper, PdfRequest, ReadResult, RenderRequest, ScanKit } from "./src/types";
export const scanKit = requireNativeModule<ScanKit>("ScanKit");
