import { randomInt } from "node:crypto";

import type { SignInCodeGenerator } from "../../application/ports/sign-in-code-generator";
import { SIGN_IN_CODE_SPACE, signInCodeFromInt } from "../../domain/sign-in-code";

/** `crypto.randomInt` draws without modulo bias (rejection sampling), from the OS CSPRNG. */
export function createSignInCodeGenerator(): SignInCodeGenerator {
  return {
    generate() {
      return signInCodeFromInt(randomInt(0, SIGN_IN_CODE_SPACE));
    },
  };
}
