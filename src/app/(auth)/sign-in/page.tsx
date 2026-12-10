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
    <main className="flex min-h-dvh items-center justify-center p-4">
      <SignInForm notice={noticeFor(error)} googleSignInEnabled={googleSignInEnabled} />
    </main>
  );
}
