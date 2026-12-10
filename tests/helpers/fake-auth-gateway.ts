import type {
  AuthGateway,
  CodeSignInResult,
  SessionState,
} from "../../src/application/ports/auth-gateway";

export class FakeAuthGateway implements AuthGateway {
  state: SessionState = { status: "unauthenticated" };
  unreachable = false;
  readonly magicLinkRequests: string[] = [];
  readonly codeAttempts: { email: string; code: string }[] = [];
  codeResult: CodeSignInResult = "signed_in";
  googleStarts = 0;
  signOuts = 0;

  async startMagicLinkSignIn(email: string): Promise<void> {
    this.assertReachable();
    this.magicLinkRequests.push(email);
  }

  async signInWithCode(email: string, code: string): Promise<CodeSignInResult> {
    this.assertReachable();
    this.codeAttempts.push({ email, code });
    return this.codeResult;
  }

  startGoogleSignIn(): void {
    this.googleStarts += 1;
  }

  async currentSession(): Promise<SessionState> {
    this.assertReachable();
    return this.state;
  }

  async signOut(): Promise<void> {
    this.assertReachable();
    this.signOuts += 1;
    this.state = { status: "unauthenticated" };
  }

  private assertReachable(): void {
    if (this.unreachable) throw new Error("network unreachable");
  }
}
