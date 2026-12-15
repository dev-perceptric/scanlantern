"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

const REFRESH_MS = 3000;

/** Reloads the server data every few seconds while a scan is still going. */
export function AutoRefresh(): ReactNode {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
