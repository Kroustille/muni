import { domainColor, domainTint, FEATURE_VISUAL } from "@/components/list-type-visual";

const MUSIC = FEATURE_VISUAL.musicPractice;

/** The `Guitar` tile in the music colour (list rows, Aujourd'hui). */
export function CompositionIconTile({ size = "md" }: { size?: "sm" | "md" }) {
  const Icon = MUSIC.icon;
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-[10px] ${
        size === "sm" ? "size-9" : "size-10"
      }`}
      style={{ backgroundColor: domainTint("musicPractice"), color: domainColor("musicPractice") }}
    >
      <Icon className="size-5" strokeWidth={1.8} />
    </span>
  );
}
