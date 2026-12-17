"use client";

import { useRef, type FormEvent } from "react";
import { confirmMagicLink } from "@/app/(auth)/sign-in/sign-in-mark";
import { Button } from "@/components/ui/Button";
import { getSessionUseCases } from "@/composition/client";
import { t } from "@/i18n";

/**
 * « Continuer » on /auth/verify: marks the device for the app's next open (023), then posts the
 * token as the plain form does without JavaScript.
 */
export function ConfirmForm({ token }: { token: string }) {
  const marking = useRef(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (marking.current) return;
    marking.current = true;
    const form = event.currentTarget;
    void confirmMagicLink({
      mark: () => getSessionUseCases().then((session) => session.noteSignIn()),
      submit: () => {
        marking.current = false;
        // The native submit: no second submit event, the browser follows the 303 to the app.
        form.submit();
      },
    });
  }

  return (
    <form method="post" action="/auth/verify/confirm" onSubmit={onSubmit}>
      <input type="hidden" name="token" value={token} />
      <Button type="submit" size="lg" fullWidth>
        {t("verify.confirm")}
      </Button>
    </form>
  );
}
