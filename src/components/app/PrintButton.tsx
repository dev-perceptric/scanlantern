"use client";

import type { ReactNode } from "react";
import { buttonClass } from "../ui";

export function PrintButton(): ReactNode {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("primary")}>
      Print or save as PDF
    </button>
  );
}
