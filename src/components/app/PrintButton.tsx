"use client";

import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClass } from "../ui";

export function PrintButton(): ReactNode {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("primary")}>
      <Printer aria-hidden="true" />
      Print or save as PDF
    </button>
  );
}
