"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BRAND_MARK_SRC } from "@/app/app-icons";
import { OPENING_SCREEN_DELAY_MS, openSession } from "@/components/session-gate-flow";
import { getSessionUseCases, startClientSync } from "@/composition/client";
import { t } from "@/i18n";

type GateState = { phase: "opening" } | { phase: "ready"; reauthRequired: boolean };

/**
 * 023 US1: a device that holds the account shows its pages at once and checks the session in
 * the background; sync starts once the check answered or failed. A first sign-in, or the open
 * right after one, waits for the server behind the waiting screen (D5).
 */
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<GateState>({ phase: "opening" });
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let stopped = false;
    void getSessionUseCases().then((session) =>
      openSession({
        openLocal: () => session.openLocal(),
        confirm: () => session.confirm(),
        startSync: startClientSync,
        show: (reauthRequired) => setState({ phase: "ready", reauthRequired }),
        toSignIn: () => router.replace("/sign-in"),
        stopped: () => stopped,
      }),
    );
    return () => {
      stopped = true;
    };
  }, [router]);

  const opening = state.phase === "opening";
  useEffect(() => {
    if (!opening) return;
    // A quick answer shows nothing; a slow one, the waiting screen rather than a blank page.
    const timer = setTimeout(() => setSlow(true), OPENING_SCREEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [opening]);

  const reauthRequired = state.phase === "ready" && state.reauthRequired;
  return (
    <>
      {/* One polite live region, on the page before its message: the waiting line, then the
          re-auth banner that now arrives over a page already on screen (T2327). */}
      <div role="status" data-testid="session-status">
        {opening && slow ? <p className="sr-only">{t("session.opening")}</p> : null}
        {reauthRequired ? (
          <div className="border-b border-trait bg-carte px-4 py-2 text-sm">
            <p className="mx-auto flex max-w-xl flex-wrap items-center gap-x-2 gap-y-1">
              <span>{t("session.reauthMessage")}</span>
              <Link href="/sign-in" className="font-medium underline">
                {t("session.reauthLink")}
              </Link>
            </p>
          </div>
        ) : null}
      </div>
      {opening ? null : children}
      {opening && slow ? <OpeningScreen /> : null}
    </>
  );
}

/** D5: the calm app ground and Muni's mark while the server answers; a gentle fade at most. */
function OpeningScreen() {
  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-brume motion-safe:animate-[sheet-fade-in_var(--motion-duration-normal)_var(--motion-ease-out)]"
      data-testid="session-opening"
    >
      <Image src={BRAND_MARK_SRC} alt="" width={64} height={64} unoptimized loading="eager" />
    </div>
  );
}
