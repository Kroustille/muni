import type { ReactNode } from "react";
import { SafeAreaFrame } from "@/components/SafeAreaFrame";

/** /auth/verify (the magic-link landing); the route handlers here render no page. */
export default function AuthRoutesLayout({ children }: { children: ReactNode }) {
  return <SafeAreaFrame>{children}</SafeAreaFrame>;
}
