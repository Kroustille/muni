"use client";

import { ScanBarcode } from "lucide-react";
import { useCallback, useState } from "react";

import { ScanModal } from "@/components/books/scan-modal";
import { IconButton } from "@/components/ui/IconButton";
import { useShowsBookScanner } from "@/components/use-is-mobile";
import { t } from "@/i18n";

export type BookScanButtonProps = {
  /** Receives the scanned ISBN; quick-add puts it in the field, which looks it up. */
  onIsbn: (isbn: string) => void;
};

/** Barcode button inside the quick-add field (FR-026: phones and touch devices, Tout/Livre). */
export function BookScanButton({ onIsbn }: BookScanButtonProps) {
  const showsScanner = useShowsBookScanner();
  const [open, setOpen] = useState(false);
  const onScanned = useCallback(
    (isbn: string) => {
      setOpen(false);
      onIsbn(isbn);
    },
    [onIsbn],
  );

  if (!showsScanner) return null;
  return (
    <>
      <IconButton
        label={t("quickAdd.scan")}
        data-testid="quick-add-scan"
        icon={<ScanBarcode className="size-5" strokeWidth={1.75} />}
        onClick={() => setOpen(true)}
      />
      <ScanModal open={open} onClose={() => setOpen(false)} onIsbn={onScanned} />
    </>
  );
}
