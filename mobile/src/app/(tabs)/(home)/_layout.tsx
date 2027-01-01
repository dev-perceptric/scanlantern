import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { BarIcon, TabStack } from "@/components/header";

export default function HomeStack(): ReactNode {
  const router = useRouter();
  return <TabStack title="Home" right={() => <BarIcon icon="settings" label="Settings" onPress={() => router.push("/settings")} />} />;
}
