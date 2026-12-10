import { BrandMark } from "@/components/BrandMark";
import { SignInForm, type SignInNotice } from "./sign-in-form";

type SignInPageProps = {
  searchParams: Promise<{ error?: string }>;
};

/** `?error=` codes set by /auth/verify/confirm and /auth/callback. */
function noticeFor(error: string | undefined): SignInNotice | null {
  switch (error) {
    case "invalid_link":
      return "linkExpired";
    case "not_allowed":
      return "notAllowed";
    case "google_failed":
    case "google_unavailable":
      return "failed";
    default:
      return null;
  }
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const { error } = await searchParams;
  const googleSignInEnabled = Boolean(process.env.GOOGLE_CLIENT_ID);

  return (
    // The brand and the form form one group, centred a little above the middle.
    <main className="flex min-h-dvh items-center justify-center p-4 pb-[max(1rem,8dvh)]">
      <div className="flex w-full max-w-sm flex-col gap-10">
        <BrandMark />
        <SignInForm notice={noticeFor(error)} googleSignInEnabled={googleSignInEnabled} />
      </div>
    </main>
  );
}
