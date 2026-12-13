import { MapPin } from "lucide-react";

import type { NamedEntityKind } from "@/domain/named-entity";
import { initialsOf } from "./entity-config";

const SIZE = {
  sm: { box: "size-9 rounded-[10px] text-[0.8125rem]", icon: "size-[1.125rem]" },
  md: { box: "size-10 rounded-[10px] text-sm", icon: "size-5" },
  lg: { box: "size-14 rounded-[14px] text-lg", icon: "size-7" },
} as const;

/**
 * A person's initials (Gabarito, `plume` on `plume-pale`) or a place's `MapPin`, 017 ui-routes.
 * Decorative: the name always sits next to it.
 */
export function EntityTile({
  kind,
  name,
  size = "md",
}: {
  kind: NamedEntityKind;
  name: string;
  size?: keyof typeof SIZE;
}) {
  const { box, icon } = SIZE[size];
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center bg-plume-pale font-display leading-none font-extrabold text-plume ${box}`}
    >
      {kind === "person" ? initialsOf(name) : <MapPin className={icon} strokeWidth={1.8} />}
    </span>
  );
}
