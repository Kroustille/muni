import { createElement, type ReactNode } from "react";

import {
  SouvenirLinkPickerTrigger,
  type LiveSouvenirLinks,
} from "@/components/links/souvenir-link-picker";
import type { SouvenirLink } from "@/domain/souvenir";

/**
 * LINK PICKER SLOT (015 T1525 → 016 T1673).
 *
 * The « Relier à… » picker is the shared LinkPicker built for 016 in `src/components/links/`.
 * The souvenir sheet and detail render whatever this slot returns next to the link chips; with
 * no picker wired they show (and let the user remove) existing links but offer no « Relier à… ».
 *
 * `SOUVENIR_LINK_PICKER` renders the shared picker's trigger (a quiet « Relier à… » button opening
 * its Sheet) that calls `onChange` with the new link set. Souvenirs store at most 10 links and
 * never a shopping item (the use cases enforce both; the picker caps the selection at 10).
 */
export type SouvenirLinkPickerProps = {
  /** Links currently on the souvenir (or in the form). */
  links: readonly SouvenirLink[];
  /** Replaces the whole set (deduplicated and validated by the use cases on save). */
  onChange?: (links: SouvenirLink[]) => void;
  /** On a page edited in place (028): saves each pick, instead of `onChange` at « Terminé ». */
  live?: LiveSouvenirLinks;
};

export type SouvenirLinkPicker = (props: SouvenirLinkPickerProps) => ReactNode;

/** The shared 016 picker (`src/components/links/souvenir-link-picker.tsx`). */
export const SOUVENIR_LINK_PICKER: SouvenirLinkPicker | undefined = (props) =>
  createElement(SouvenirLinkPickerTrigger, props);
