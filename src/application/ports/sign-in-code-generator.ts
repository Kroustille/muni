export interface SignInCodeGenerator {
  /** Six decimal digits drawn uniformly by a cryptographically secure source (leading zeros kept). */
  generate(): string;
}
