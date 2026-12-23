"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import {
  SHARE_VIEW_LOADING,
  type ShareActionResult,
  type ShareView,
} from "@/application/wishlist/wishlist-share-client";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { Toast } from "@/components/ui/Toast";
import { useOnline } from "@/components/use-online";
import { PreviewSheet } from "@/components/wishlist/preview-sheet";
import {
  deviceShareClock,
  shareDateLabel,
  withShareDate,
} from "@/components/wishlist/share-labels";
import { getWishlistShareClient } from "@/composition/client";
import { SHARE_DISPLAY_NAME_MAX } from "@/domain/wishlist";
import { t } from "@/i18n";

const COPIED_TOAST_MS = 2500;
/** After stopping the link, focus lands on the name field of « Créer le lien ». */
const FIRST_FIELD = "input, button";

type Dialog = "regenerate" | "revoke" | "rename" | null;

/**
 * « Partager tes envies » (018 ui-routes § Share sheet). Each opening reads the status from the
 * server; the URL lives in this component's state while the sheet is open and goes with it on
 * close — never in IndexedDB, localStorage or the outbox. One primary action at most.
 */
export function ShareSheet({
  open,
  onClose,
  onViewChange,
}: {
  open: boolean;
  onClose: () => void;
  /** Every view read or reached here, so the card and Réglages follow. */
  onViewChange?: (view: ShareView) => void;
}) {
  const online = useOnline();
  const [view, setView] = useState<ShareView>(SHARE_VIEW_LOADING);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [networkDown, setNetworkDown] = useState(false);
  const [name, setName] = useState(t("wishlist.share.name.default"));
  const [nameInvalid, setNameInvalid] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onViewChangeRef = useRef(onViewChange);
  onViewChangeRef.current = onViewChange;

  const show = useCallback((next: ShareView) => {
    setView(next);
    onViewChangeRef.current?.(next);
  }, []);

  const load = useCallback(async () => {
    const client = await getWishlistShareClient();
    setCanShare(client.canShare());
    return client.status();
  }, []);

  // Each opening reads the status (and again when the network comes back on an offline sheet).
  const needsStatus = open && (view.kind === "loading" || (view.kind === "offline" && online));
  useEffect(() => {
    if (!needsStatus) return;
    let cancelled = false;
    void load().then((next) => {
      if (!cancelled) show(next);
    });
    return () => {
      cancelled = true;
    };
  }, [needsStatus, load, show]);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  function close() {
    // The URL goes with the sheet.
    setView(SHARE_VIEW_LOADING);
    setDialog(null);
    setPreviewOpen(false);
    setFailed(false);
    setNetworkDown(false);
    setNameInvalid(false);
    setName(t("wishlist.share.name.default"));
    onClose();
  }

  async function run(action: () => Promise<ShareActionResult>, after?: (next: ShareView) => void) {
    setBusy(true);
    setFailed(false);
    setNetworkDown(false);
    try {
      const result = await action();
      if (result.ok) {
        setDialog(null);
        setNameInvalid(false);
        show(result.view);
        after?.(result.view);
      } else if (result.reason === "invalid_display_name") {
        setNameInvalid(true);
      } else if (result.reason === "offline") {
        // Keeps a URL already on screen (copy and share still work) and lets the person retry.
        setDialog(null);
        setNetworkDown(true);
      } else {
        setDialog(null);
        setFailed(true);
      }
    } finally {
      setBusy(false);
    }
  }

  const client = () => getWishlistShareClient();

  const focusFirst = useRef(false);
  function focusFirstField() {
    focusFirst.current = true;
  }
  // Once the new view is there: a frame later could still be the old one, about to go.
  useEffect(() => {
    if (!focusFirst.current) return;
    focusFirst.current = false;
    bodyRef.current?.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
  }, [view]);

  function showCopied() {
    clearTimeout(copiedTimer.current);
    setCopied(true);
    copiedTimer.current = setTimeout(() => setCopied(false), COPIED_TOAST_MS);
  }

  async function copy(url: string) {
    if (await (await client()).copy(url)) showCopied();
  }

  async function send(url: string, title: string) {
    const outcome = await (await client()).send({ title, url });
    if (outcome === "copied") showCopied();
  }

  const offline = !online || view.kind === "offline" || networkDown;
  const manageDisabled = !online || view.kind === "offline" || busy;
  const clock = deviceShareClock();
  const share = "share" in view ? view.share : null;
  const currentName = share?.displayName ?? name;

  const previewButton = (
    <Button
      variant="quiet"
      onClick={() => setPreviewOpen(true)}
      data-testid="wishlist-share-preview"
    >
      {t("wishlist.share.preview")}
    </Button>
  );
  const revokeButton = (
    <Button
      variant="quiet"
      disabled={manageDisabled}
      onClick={() => setDialog("revoke")}
      data-testid="wishlist-share-revoke"
    >
      {t("wishlist.share.revoke")}
    </Button>
  );
  const regenerateNow = (
    <Button
      variant="primary"
      fullWidth
      disabled={manageDisabled}
      onClick={() => void run(async () => (await client()).regenerate(currentName))}
      data-testid="wishlist-share-regenerate"
    >
      {t("wishlist.share.regenerateFresh")}
    </Button>
  );

  let content: ReactNode;
  switch (view.kind) {
    case "loading":
      content = (
        <>
          <p className="text-sourdine" data-testid="wishlist-share-loading">
            {t("wishlist.share.loading")}
          </p>
          <Actions quiet={[previewButton]} />
        </>
      );
      break;
    case "offline":
    case "error":
      content = <Actions quiet={[previewButton]} />;
      break;
    case "none":
      content = (
        <>
          <p>{t("wishlist.share.intro")}</p>
          <TextField
            label={t("wishlist.share.name")}
            value={name}
            maxLength={SHARE_DISPLAY_NAME_MAX}
            onChange={(event) => {
              setName(event.target.value);
              setNameInvalid(false);
            }}
            error={nameInvalid ? t("wishlist.share.name.invalid") : undefined}
            data-testid="wishlist-share-name"
          />
          <Actions
            primary={
              <Button
                variant="primary"
                fullWidth
                disabled={manageDisabled}
                onClick={() => void run(async () => (await client()).create(name))}
                data-testid="wishlist-share-create"
              >
                {t("wishlist.share.create")}
              </Button>
            }
            quiet={[previewButton]}
          />
        </>
      );
      break;
    case "active": {
      const { url } = view;
      const copyButton = (variant: "primary" | "secondary") => (
        <Button
          variant={variant}
          fullWidth
          onClick={() => void copy(url)}
          data-testid="wishlist-share-copy"
        >
          {t("wishlist.share.copy")}
        </Button>
      );
      content = (
        <>
          <TextField
            label={t("wishlist.share.url")}
            value={url}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
            data-testid="wishlist-share-url"
          />
          <div className="flex flex-col gap-0.5 text-[0.8125rem] text-sourdine">
            <p data-testid="wishlist-share-valid-until">
              {withShareDate(
                t("wishlist.share.validUntil"),
                shareDateLabel(view.share.expiresAt, clock),
              )}
            </p>
            <p>{t("wishlist.share.anyone")}</p>
          </div>
          <Actions
            primary={
              canShare ? (
                <Button
                  variant="primary"
                  fullWidth
                  onClick={() => void send(url, view.share.displayName)}
                  data-testid="wishlist-share-share"
                >
                  {t("wishlist.share.share")}
                </Button>
              ) : (
                copyButton("primary")
              )
            }
            secondary={canShare ? copyButton("secondary") : undefined}
            quiet={[
              previewButton,
              <Button
                key="rename"
                variant="quiet"
                disabled={manageDisabled}
                onClick={() => {
                  setName(view.share.displayName);
                  setNameInvalid(false);
                  setDialog("rename");
                }}
                data-testid="wishlist-share-rename"
              >
                {t("wishlist.share.rename")}
              </Button>,
              <Button
                key="regenerate"
                variant="quiet"
                disabled={manageDisabled}
                onClick={() => setDialog("regenerate")}
                data-testid="wishlist-share-regenerate"
              >
                {t("wishlist.share.regenerate")}
              </Button>,
              revokeButton,
            ]}
          />
        </>
      );
      break;
    }
    case "expired":
      content = (
        <>
          <p data-testid="wishlist-share-expired">
            {withShareDate(
              t("wishlist.share.expired.body"),
              shareDateLabel(view.share.expiresAt, clock),
            )}
          </p>
          <Actions primary={regenerateNow} quiet={[previewButton, revokeButton]} />
        </>
      );
      break;
    case "invalidated":
      content = (
        <>
          <p data-testid="wishlist-share-invalidated">{t("wishlist.share.invalidated.body")}</p>
          <Actions primary={regenerateNow} quiet={[previewButton, revokeButton]} />
        </>
      );
      break;
    case "unavailable":
      content = (
        <>
          <p data-testid="wishlist-share-unavailable">{t("wishlist.share.unavailable.body")}</p>
          <Actions quiet={view.share === null ? [previewButton] : [previewButton, revokeButton]} />
        </>
      );
      break;
  }

  return (
    <>
      <Sheet
        open={open}
        onClose={close}
        title={t("wishlist.share.title")}
        testId="wishlist-share-sheet"
      >
        <div ref={bodyRef} className="flex flex-col gap-4 pb-2">
          {offline ? (
            <p className="text-sourdine" data-testid="wishlist-share-offline">
              {t("wishlist.share.offline")}
            </p>
          ) : null}
          {failed || view.kind === "error" ? (
            <p role="alert" className="text-erreur" data-testid="wishlist-share-error">
              {t("wishlist.share.error")}
            </p>
          ) : null}
          {content}
        </div>
      </Sheet>

      <Sheet
        open={open && dialog === "regenerate"}
        onClose={() => setDialog(null)}
        title={t("wishlist.share.confirmRegenerate.title")}
        testId="wishlist-share-confirm-regenerate"
      >
        <div className="flex flex-col gap-4 pb-2">
          <p>{t("wishlist.share.confirmRegenerate.body")}</p>
          <Actions
            primary={
              <Button
                variant="primary"
                fullWidth
                disabled={manageDisabled}
                onClick={() => void run(async () => (await client()).regenerate(currentName))}
                data-testid="wishlist-share-confirm-regenerate-ok"
              >
                {t("wishlist.share.confirmRegenerate.confirm")}
              </Button>
            }
            quiet={[
              <Button key="cancel" variant="quiet" onClick={() => setDialog(null)}>
                {t("action.cancel")}
              </Button>,
            ]}
          />
        </div>
      </Sheet>

      <Sheet
        open={open && dialog === "revoke"}
        onClose={() => setDialog(null)}
        title={t("wishlist.share.confirmRevoke.title")}
        testId="wishlist-share-confirm-revoke"
      >
        <div className="flex flex-col gap-4 pb-2">
          <p>{t("wishlist.share.confirmRevoke.body")}</p>
          <Actions
            secondary={
              <Button
                variant="secondary"
                fullWidth
                disabled={manageDisabled}
                onClick={() => void run(async () => (await client()).revoke(), focusFirstField)}
                data-testid="wishlist-share-confirm-revoke-ok"
              >
                {t("wishlist.share.confirmRevoke.confirm")}
              </Button>
            }
            quiet={[
              <Button key="cancel" variant="quiet" onClick={() => setDialog(null)}>
                {t("action.cancel")}
              </Button>,
            ]}
          />
        </div>
      </Sheet>

      <Sheet
        open={open && dialog === "rename"}
        onClose={() => setDialog(null)}
        title={t("wishlist.share.rename")}
        testId="wishlist-share-rename-sheet"
      >
        <form
          className="flex flex-col gap-4 pb-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => (await client()).rename(name));
          }}
        >
          <TextField
            label={t("wishlist.share.name")}
            value={name}
            maxLength={SHARE_DISPLAY_NAME_MAX}
            onChange={(event) => {
              setName(event.target.value);
              setNameInvalid(false);
            }}
            error={nameInvalid ? t("wishlist.share.name.invalid") : undefined}
            data-testid="wishlist-share-rename-name"
          />
          <Button
            type="submit"
            variant="primary"
            fullWidth
            disabled={manageDisabled}
            data-testid="wishlist-share-rename-save"
          >
            {t("action.save")}
          </Button>
        </form>
      </Sheet>

      <PreviewSheet
        open={open && previewOpen}
        onClose={() => setPreviewOpen(false)}
        displayName={share?.displayName ?? null}
      />

      {open && copied ? <Toast message={t("wishlist.share.copied")} /> : null}
    </>
  );
}

/** Primary first, then the secondary, then the quiet ones in a wrapping row. */
function Actions({
  primary,
  secondary,
  quiet = [],
}: {
  primary?: ReactNode;
  secondary?: ReactNode;
  quiet?: ReactNode[];
}) {
  return (
    <div className="flex flex-col gap-2">
      {primary}
      {secondary}
      {quiet.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-x-1">
          {quiet.map((node, index) => (
            <span key={index} className="contents">
              {node}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
