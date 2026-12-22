"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { SignOutOptions } from "@/application/session";
import { leaveOpenField } from "@/components/direct-edit/open-field";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Sheet } from "@/components/ui/Sheet";
import { getSessionUseCases } from "@/composition/client";
import { t, tPlural } from "@/i18n";

type Dialog = { kind: "unsynced" | "offline"; pending: number };

/**
 * « Se déconnecter » (Réglages). Sign-out wipes the device, so it first pushes the pending
 * writes; when some could not reach the server it asks before losing them, and offline it
 * explains that signing out needs a connection (the server session cannot end without it).
 */
export function SignOutSetting() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  async function signOut(options?: SignOutOptions) {
    setDialog(null);
    setFailed(false);
    setBusy(true);
    try {
      // A text still open is saved first, so it is synced before the device is wiped (028).
      await leaveOpenField();
      const session = await getSessionUseCases();
      const result = await session.signOut(options);
      if (result.status === "signed-out") {
        // The wipe already restarts the app at /sign-in: stay busy until the page leaves.
        router.replace("/sign-in");
        return;
      }
      setDialog({ kind: result.status, pending: result.pending });
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  const close = () => setDialog(null);
  const cancelButton = (
    <button
      ref={cancelRef}
      type="button"
      data-variant="secondary"
      className={buttonClasses({ variant: "secondary", fullWidth: true })}
      onClick={close}
    >
      {t("action.cancel")}
    </button>
  );

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void signOut()}
      >
        {busy ? t("settings.signOut.pending") : t("settings.signOut")}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm text-erreur">
          {t("settings.signOut.error")}
        </p>
      ) : null}

      <Sheet
        open={dialog?.kind === "unsynced"}
        onClose={close}
        title={t("settings.signOut.unsynced.title")}
        initialFocusRef={cancelRef}
        testId="sign-out-unsynced-sheet"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            {cancelButton}
            <Button
              variant="danger"
              fullWidth
              onClick={() => void signOut({ discardUnsynced: true })}
            >
              {t("settings.signOut.confirm")}
            </Button>
          </div>
        }
      >
        <p className="pb-2 text-sourdine">
          {tPlural("settings.signOut.unsynced.body", dialog?.pending ?? 0)}
        </p>
      </Sheet>

      <Sheet
        open={dialog?.kind === "offline"}
        onClose={close}
        title={t("settings.signOut.offline.title")}
        initialFocusRef={cancelRef}
        testId="sign-out-offline-sheet"
        footer={cancelButton}
      >
        <div className="flex flex-col gap-2 pb-2 text-sourdine">
          <p>{t("settings.signOut.offline.body")}</p>
          {dialog && dialog.pending > 0 ? (
            <p>{tPlural("settings.signOut.offline.pending", dialog.pending)}</p>
          ) : null}
        </div>
      </Sheet>
    </div>
  );
}
