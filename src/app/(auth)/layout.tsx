import type { ReactNode } from "react";
import { SafeAreaFrame } from "@/components/SafeAreaFrame";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <SafeAreaFrame>{children}</SafeAreaFrame>;
}
