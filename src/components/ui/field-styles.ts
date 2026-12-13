/**
 * Class recipes for text fields (design spec § 8 « Field »): label above, value 16 px, border
 * `controle` (3:1 on carte and brume), 2 px `plume` on focus (global ring), 2 px `erreur` when
 * invalid. Shared by TextField, Select, MultilineField and inline inputs.
 */

export function fieldClasses({
  invalid = false,
  className = "",
}: { invalid?: boolean; className?: string } = {}): string {
  return [
    "min-h-11 rounded-control bg-carte px-3 text-base text-encre placeholder:text-sourdine focus-visible:border-plume disabled:opacity-60",
    invalid ? "border-2 border-erreur" : "border border-controle",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export function fieldLabelClasses(className = ""): string {
  return ["text-sm text-sourdine", className].filter(Boolean).join(" ");
}
