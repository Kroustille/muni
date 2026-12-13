"use client";

import { useEffect, useState } from "react";
import type { EntityRef, LinkedGroup } from "@/application/links/link-view";
import type { SouvenirLinkActions } from "@/application/links/souvenir-link-actions";
import type { ProjectLinkActions } from "@/application/code-projects/project-link-actions";
import type { PeopleLinkActions } from "@/application/people-places/link-actions";
import { getClientLinks } from "@/composition/client";

export type LinkedState = {
  /** null while loading. */
  groups: LinkedGroup[] | null;
  /** Souvenir link writes; null until the composition root wires them (actions hidden). */
  actions: SouvenirLinkActions | null;
  /** Project → item link writes (020); null without code projects. */
  projectActions?: ProjectLinkActions | null;
  /** People and places link writes (017); null without people. */
  peopleActions?: PeopleLinkActions | null;
};

/** Liés of an entity, kept up to date with the souvenir and item stores. */
export function useLinked(target: EntityRef): LinkedState {
  const [state, setState] = useState<LinkedState>({ groups: null, actions: null });
  const { kind, id } = target;

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getClientLinks().then((links) => {
      if (cancelled) return;
      const refresh = () =>
        void links.linkView.linkedTo({ kind, id }).then((groups) => {
          if (!cancelled) {
            setState({
              groups,
              actions: links.souvenirLinkActions,
              projectActions: links.projectLinkActions,
              peopleActions: links.peopleLinkActions,
            });
          }
        });
      refresh();
      unsubscribe = links.linkView.subscribe(refresh);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [kind, id]);

  return state;
}
