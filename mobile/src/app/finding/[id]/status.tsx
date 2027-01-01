import type { ReactNode } from "react";
import { FindingForm } from "@/components/FindingForm";

export default function ChangeStatus(): ReactNode {
  return <FindingForm mode="status" />;
}
