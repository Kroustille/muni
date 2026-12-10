"use client";

import { CameraOff, Check, Flashlight, FlashlightOff, Keyboard, ScanBarcode } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";

import {
  BARCODE_SCAN_GUIDE,
  type BarcodeCameraControls,
  type BarcodeCameraState,
} from "@/application/ports/barcode-scanner";
import { createBookBarcodeScanner } from "@/composition/client";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { isValidIsbn, normalizeIsbn } from "@/domain/isbn";
import { t } from "@/i18n";

export type ScanModalProps = {
  open: boolean;
  onClose: () => void;
  onIsbn: (isbn: string) => void;
};

/** How long the « ISBN trouvé » confirmation shows before the sheet hands the ISBN over. */
const FOUND_HOLD_MS = 450;

type CameraProblem = "denied" | "unavailable";

function subscribeToVisibility(onChange: () => void): () => void {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** True while the page is in the background (app switcher, locked phone). */
function usePageHidden(): boolean {
  return useSyncExternalStore(
    subscribeToVisibility,
    () => document.visibilityState === "hidden",
    () => false,
  );
}

/** A short buzz where the Vibration API exists (Android); iOS Safari has none. */
function buzz(): void {
  try {
    navigator.vibrate?.(40);
  } catch {
    // Vibration is a nicety.
  }
}

/** Keeps the frame that held the barcode on screen once the camera stops. */
function freezeFrame(video: HTMLVideoElement, still: HTMLCanvasElement | null): void {
  video.pause();
  if (still === null || video.videoWidth === 0) return;
  still.width = video.videoWidth;
  still.height = video.videoHeight;
  still.getContext("2d")?.drawImage(video, 0, 0);
}

export function ScanModal({ open, onClose, onIsbn }: ScanModalProps) {
  return (
    <BottomSheet open={open} onClose={onClose} title={t("books.scan.title")} testId="scan-sheet">
      <ScanPanel onIsbn={onIsbn} />
    </BottomSheet>
  );
}

/** Mounted only while the sheet is open: closing it unmounts this and stops the camera. */
function ScanPanel({ onIsbn }: { onIsbn: (isbn: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stillRef = useRef<HTMLCanvasElement>(null);
  const cameraRef = useRef<BarcodeCameraControls | null>(null);
  const [mode, setMode] = useState<"camera" | "manual">("camera");
  const [camera, setCamera] = useState<BarcodeCameraState | null>(null);
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  const [found, setFound] = useState<string | null>(null);
  const hidden = usePageHidden();
  const handOver = useEffectEvent((isbn: string) => onIsbn(isbn));

  // The camera runs only while scanning on a visible page: switching apps, typing the ISBN
  // or a found barcode stops every track, so the camera light goes off.
  useEffect(() => {
    if (mode !== "camera" || hidden || found !== null) return;
    const video = videoRef.current;
    if (video === null) return;

    let cancelled = false;
    const {
      scanner,
      camera: controls,
      stopTracks,
    } = createBookBarcodeScanner(video, {
      onCameraState: (state) => {
        if (cancelled) return;
        setProblem(null);
        setCamera(state);
      },
    });
    cameraRef.current = controls;

    void (async () => {
      try {
        await scanner.scanContinuous((isbn) => {
          if (cancelled) return;
          scanner.stop();
          freezeFrame(video, stillRef.current);
          buzz();
          setFound(isbn);
        });
      } catch (error) {
        if (cancelled) return;
        const name = error instanceof Error ? error.name : "";
        setProblem(
          name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable",
        );
      }
    })();

    return () => {
      cancelled = true;
      cameraRef.current = null;
      scanner.stop();
      stopTracks();
      setCamera(null);
    };
  }, [mode, hidden, found]);

  useEffect(() => {
    if (found === null) return;
    const timer = setTimeout(() => handOver(found), FOUND_HOLD_MS);
    return () => clearTimeout(timer);
  }, [found]);

  if (mode === "manual") {
    return (
      <ManualIsbnForm
        onIsbn={onIsbn}
        onBack={() => {
          setProblem(null);
          setMode("camera");
        }}
      />
    );
  }

  const status = found === null ? "" : t("books.scan.found").replace("{isbn}", found);
  const showControls = found === null && problem === null && camera !== null;

  return (
    <div className="flex flex-col gap-3 pb-1">
      <div
        data-testid="scan-preview"
        className="relative aspect-[3/4] max-h-[56dvh] w-full overflow-hidden rounded-card bg-black"
      >
        <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
        <canvas
          ref={stillRef}
          aria-hidden
          className={found === null ? "hidden" : "absolute inset-0 h-full w-full object-cover"}
        />
        {problem === null ? <ScanGuide found={found !== null} /> : null}

        {problem !== null ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 px-6 text-center text-white">
            <CameraOff aria-hidden className="size-8" strokeWidth={1.75} />
            <p className="text-sm">
              {t(problem === "denied" ? "books.scan.cameraDenied" : "books.scan.cameraUnavailable")}
            </p>
          </div>
        ) : null}

        {problem === null && camera === null && found === null ? (
          <p className="absolute inset-x-0 bottom-4 text-center text-sm text-white/80">
            {t("books.scan.starting")}
          </p>
        ) : null}

        {showControls && camera.torch !== null ? (
          <button
            type="button"
            aria-pressed={camera.torch}
            aria-label={t("books.scan.torch")}
            title={t("books.scan.torch")}
            data-testid="scan-torch"
            onClick={() => void cameraRef.current?.setTorch(!camera.torch)}
            className="absolute top-3 right-3 inline-flex size-11 items-center justify-center rounded-full bg-black/50 text-white transition-colors duration-150 aria-pressed:bg-white aria-pressed:text-black"
          >
            {camera.torch ? (
              <Flashlight aria-hidden className="size-5" strokeWidth={1.75} />
            ) : (
              <FlashlightOff aria-hidden className="size-5" strokeWidth={1.75} />
            )}
          </button>
        ) : null}

        {showControls && camera.zoomLevels.length > 1 ? (
          <div
            role="group"
            aria-label={t("books.scan.zoom")}
            data-testid="scan-zoom"
            className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-black/50 p-1"
          >
            {camera.zoomLevels.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={camera.zoom === level}
                onClick={() => void cameraRef.current?.setZoom(level)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-2 text-sm font-semibold text-white transition-colors duration-150 aria-pressed:bg-white aria-pressed:text-black"
              >
                {t("books.scan.zoomLevel").replace("{level}", String(level))}
              </button>
            ))}
          </div>
        ) : null}

        <p
          role="status"
          className={
            found === null
              ? "sr-only"
              : "absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-carte px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-encre"
          }
        >
          {status}
        </p>
      </div>

      {problem === null ? <p className="text-sm text-sourdine">{t("books.scan.hint")}</p> : null}
      <Button
        type="button"
        variant="secondary"
        fullWidth
        data-testid="scan-manual"
        onClick={() => setMode("manual")}
      >
        <Keyboard aria-hidden className="size-5" strokeWidth={1.75} />
        {t("books.scan.manual")}
      </Button>
    </div>
  );
}

/** The target frame: corners over a dimmed preview, matching the band the camera decodes. */
function ScanGuide({ found }: { found: boolean }) {
  const corner = `absolute size-7 transition-colors duration-150 ${
    found ? "border-success" : "border-white"
  }`;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
    >
      <div
        data-testid="scan-guide"
        className="relative rounded-[14px] shadow-[0_0_0_100vmax_rgb(0_0_0/0.38)]"
        style={{
          width: `${BARCODE_SCAN_GUIDE.width * 100}%`,
          height: `${BARCODE_SCAN_GUIDE.height * 100}%`,
        }}
      >
        <span className={`${corner} top-0 left-0 rounded-tl-[14px] border-t-3 border-l-3`} />
        <span className={`${corner} top-0 right-0 rounded-tr-[14px] border-t-3 border-r-3`} />
        <span className={`${corner} bottom-0 left-0 rounded-bl-[14px] border-b-3 border-l-3`} />
        <span className={`${corner} right-0 bottom-0 rounded-br-[14px] border-r-3 border-b-3`} />
        {found ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-success text-carte">
              <Check className="size-7" strokeWidth={2.5} />
            </span>
          </span>
        ) : (
          <span className="absolute inset-x-4 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-aube/80" />
        )}
      </div>
    </div>
  );
}

function ManualIsbnForm({
  onIsbn,
  onBack,
}: {
  onIsbn: (isbn: string) => void;
  onBack: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValidIsbn(value)) {
      setError(t("books.scan.manualInvalid"));
      return;
    }
    onIsbn(normalizeIsbn(value));
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3 pb-1">
      <TextField
        label={t("field.isbn")}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError(undefined);
        }}
        error={error}
        data-testid="scan-manual-input"
        autoFocus
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        inputMode="text"
        enterKeyHint="search"
      />
      <Button type="submit" fullWidth data-testid="scan-manual-submit">
        {t("books.lookup.search")}
      </Button>
      <Button type="button" variant="quiet" fullWidth onClick={onBack}>
        <ScanBarcode aria-hidden className="size-5" strokeWidth={1.75} />
        {t("books.scan.backToCamera")}
      </Button>
    </form>
  );
}
