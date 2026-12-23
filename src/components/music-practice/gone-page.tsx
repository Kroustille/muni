"use client";

import Link from "next/link";

import type { OwnerRef } from "@/application/direct-edit/types";
import { GoneRestore } from "@/components/direct-edit/gone-restore";
import { DetailBackLink } from "@/components/DetailBackLink";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

/**
 * A set or a piece that was deleted, or never there. « Restaurer » shows as long as the device has
 * it, as before 028.
 */
export function GonePage({
  owner,
  exists,
  back,
  message,
}: {
  owner: OwnerRef;
  exists: boolean;
  back: { href: string; label: string };
  message: string;
}) {
  return (
    <main className="flex flex-col gap-4">
      <DetailBackLink {...back} />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="set-piece-gone">
          {exists ? t("edit.gone") : message}
        </p>
        {exists ? <GoneRestore owner={owner} /> : null}
        <Link href={back.href} className={buttonClasses({ variant: "secondary" })}>
          {back.label}
        </Link>
      </div>
    </main>
  );
}
