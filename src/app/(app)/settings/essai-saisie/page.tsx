"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { DirectEditBackendContext } from "@/components/direct-edit/direct-edit-backend";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { Button } from "@/components/ui/Button";
import { getUnfinishedTexts } from "@/composition/client";
import { t } from "@/i18n";

import { TrialBlock, TrialBody, TrialTitle, useTrial } from "./trial-block";
import { trialBackend, trialOwner, trialStore, type TrialId } from "./trial-store";

const BLOCKS: readonly TrialId[] = ["title", "long", "add", "under", "ground", "toast", "killed"];

/**
 * « Essai de saisie » (028 T2822): five minutes on the installed iPhone app, to know whether a
 * text edited where it is read feels right there. Linked from nowhere; T2832 deletes it.
 */
export default function TypingTrialPage() {
  const { lines } = useTrial();
  const [copied, setCopied] = useState(false);

  const copyResults = async () => {
    const results = BLOCKS.map((id, index) =>
      [`${index + 1}.`, ...[...(lines[id] ?? [])].reverse()].join("\n"),
    );
    await navigator.clipboard.writeText(
      [navigator.userAgent, innerMargin(), ...results].join("\n\n"),
    );
    setCopied(true);
  };

  return (
    <DirectEditBackendContext.Provider value={trialBackend}>
      <main className="mx-auto flex max-w-xl flex-col gap-4 p-4">
        <h1>{t("edit.trial.title")}</h1>
        <p className="text-sourdine">{t("edit.trial.intro")}</p>

        <TrialBlock
          id="title"
          number={1}
          title={t("edit.trial.title.title")}
          what={t("edit.trial.title.what")}
        >
          <TrialTitle id="title" />
        </TrialBlock>

        <TrialBlock
          id="long"
          number={2}
          title={t("edit.trial.long.title")}
          what={t("edit.trial.long.what")}
        >
          <TrialBody id="long" />
        </TrialBlock>

        <TrialBlock
          id="add"
          number={3}
          title={t("edit.trial.add.title")}
          what={t("edit.trial.add.what")}
        >
          <TrialBody id="add" />
          <AddWords />
        </TrialBlock>

        <TrialBlock
          id="under"
          number={4}
          title={t("edit.trial.under.title")}
          what={t("edit.trial.under.what")}
        >
          <TrialBody id="under" />
          <UnderText />
        </TrialBlock>

        <TrialBlock
          id="ground"
          number={5}
          title={t("edit.trial.ground.title")}
          what={t("edit.trial.ground.what")}
        >
          <TrialBody id="ground" />
          <div className="h-40" data-testid="trial-empty-ground" />
        </TrialBlock>

        <TrialBlock
          id="toast"
          number={6}
          title={t("edit.trial.toast.title")}
          what={t("edit.trial.toast.what")}
        >
          <div className="flex flex-col gap-4">
            <TrialTitle id="toast" />
            <TrialBody id="toast" />
          </div>
        </TrialBlock>

        <TrialBlock
          id="killed"
          number={7}
          title={t("edit.trial.killed.title")}
          what={t("edit.trial.killed.what")}
        >
          <TrialBody id="killed" />
          <FoundAgain />
        </TrialBlock>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void copyResults()} data-testid="trial-copy">
            {t("edit.trial.copy")}
          </Button>
          <Button variant="quiet" onClick={() => trialStore.reset()} data-testid="trial-reset">
            {t("edit.trial.reset")}
          </Button>
          <p role="status" className="text-sm text-sourdine">
            {copied ? t("edit.trial.copied") : ""}
          </p>
        </div>
      </main>
    </DirectEditBackendContext.Provider>
  );
}

function AddWords() {
  const { open, openField } = useDirectEdit();
  const { body } = useTrial().rows[trialOwner("add").id];
  if (body !== null || openField !== null) return null;
  return (
    <Button
      variant="secondary"
      size="sm"
      data-add="body"
      data-testid="edit-add"
      aria-label={t("edit.add", { field: t("edit.trial.add.label") })}
      onClick={() => open("body")}
    >
      {t("edit.trial.add.button")}
    </Button>
  );
}

/** Right under the text, where folding it would move them. */
function UnderText() {
  const [taps, setTaps] = useState(0);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="secondary"
        size="sm"
        data-testid="trial-button"
        onClick={() => setTaps(taps + 1)}
      >
        {t("edit.trial.under.button", { taps })}
      </Button>
      <Link
        href="/settings"
        className="inline-flex min-h-11 items-center px-2 font-semibold text-plume underline"
        data-testid="trial-link"
      >
        {t("edit.trial.under.link")}
      </Link>
    </div>
  );
}

/** What the killed app left: saved in its text, or offered. */
function FoundAgain() {
  const { open } = useDirectEdit();
  const [offered, setOffered] = useState<UnfinishedText | null>(null);
  useEffect(() => {
    if (trialStore.readKilled()) trialStore.say("killed", t("edit.trial.killed.saved"));
    const { id } = trialOwner("killed");
    let gone = false;
    void getUnfinishedTexts()
      .leftovers()
      .then((copies) => {
        const copy = copies.findLast((left) => left.owner.id === id);
        if (gone || copy === undefined) return;
        setOffered(copy);
        trialStore.say("killed", t("edit.trial.killed.offered"));
      });
    return () => {
      gone = true;
    };
  }, []);
  if (offered === null) return null;
  const drop = () => {
    getUnfinishedTexts().drop(offered);
    setOffered(null);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-2 pt-2 text-sm" data-testid="edit-found">
      <p>{t("edit.found")}</p>
      <Button
        variant="quiet"
        size="sm"
        data-testid="edit-found-resume"
        onClick={() => {
          open("body", { resumed: offered.text });
          drop();
        }}
      >
        {t("edit.found.resume")}
      </Button>
      <Button variant="quiet" size="sm" data-testid="edit-found-forget" onClick={drop}>
        {t("edit.found.forget")}
      </Button>
    </div>
  );
}

/** iOS draws a textarea's words 3 px inside it; globals.css makes up for it. This checks it. */
function innerMargin(): string {
  const probe = document.createElement("textarea");
  const span = document.createElement("span");
  probe.value = "mmmmmmmmmmmm";
  span.textContent = probe.value;
  probe.rows = 1;
  probe.style.cssText = "position:absolute;width:10px;padding:0;border:0;white-space:pre";
  span.style.cssText = "position:absolute;white-space:pre;font:inherit";
  document.body.append(probe, span);
  const inside = probe.scrollWidth - span.getBoundingClientRect().width;
  probe.remove();
  span.remove();
  return t("edit.trial.innerMargin", { px: Math.round(inside * 10) / 10 });
}
