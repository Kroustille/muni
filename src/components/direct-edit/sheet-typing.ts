import { useEffect, useRef, type KeyboardEvent } from "react";

/** The app in the background, or the page left: what was typed is saved as when it is left. */
export function useSavedOnLeaving(save: () => void): void {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const leave = () => latest.current();
    const onHidden = () => {
      if (document.hidden) leave();
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);
}

/** Return saves and puts the phone's keyboard away. */
export function leaveOnReturn(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.blur();
}
