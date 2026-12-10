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
    // Brand and form as one group in the upper part of the screen, clear of the phone keyboard.
    <main className="flex min-h-dvh justify-center px-4 pt-[max(2.5rem,14dvh)] pb-10">
      <div className="flex w-full max-w-sm flex-col gap-10">
        <BrandMark />
        <SignInForm notice={noticeFor(error)} googleSignInEnabled={googleSignInEnabled} />
      </div>
    </main>
  );
}
