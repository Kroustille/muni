import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerContainer } from "@/app/api/_lib/server-container";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

export const metadata: Metadata = {
  title: `${t("signIn.title")} · ${t("app.name")}`,
  // Same-origin keeps the Origin header on the confirm POST ("no-referrer" would null it).
  referrer: "same-origin",
  robots: { index: false, follow: false },
};

type VerifyPageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

/**
 * Magic-link landing: a plain GET only looks the token up (mail scanners that open links
 * must not burn it or get the session). The button posts it to /auth/verify/confirm.
 */
export default async function VerifyPage({ searchParams }: VerifyPageProps) {
  const { token } = await searchParams;
  const value = typeof token === "string" ? token : "";
  const identity = await getServerContainer().magicLink.peekMagicLink(value);
  if (!identity) redirect("/sign-in?error=invalid_link");

  const [beforeEmail, afterEmail = ""] = t("verify.signInAs").split("{email}");

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex flex-col gap-3">
          <h1>{t("signIn.title")}</h1>
          <p className="text-base text-sourdine">
            {beforeEmail}
            <strong className="font-semibold break-all text-encre">{identity.email}</strong>
            {afterEmail}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <form method="post" action="/auth/verify/confirm">
            <input type="hidden" name="token" value={value} />
            <Button type="submit" size="lg" fullWidth>
              {t("verify.confirm")}
            </Button>
          </form>
          <Link href="/sign-in" className={buttonClasses({ variant: "quiet", fullWidth: true })}>
            {t("verify.otherAddress")}
          </Link>
        </div>
      </div>
    </main>
  );
}
