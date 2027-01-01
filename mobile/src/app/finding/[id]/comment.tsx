import type { ReactNode } from "react";
import { FindingForm } from "@/components/FindingForm";

export default function AddComment(): ReactNode {
  return <FindingForm mode="comment" />;
}
