"use client";

import { useState } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { itemEdit, statusEdit } from "@/application/direct-edit/work-edits";
import { withPersonNames } from "@/application/people-places/item-person-names";
import { AddLine, type AddField } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectLink } from "@/components/direct-edit/direct-link";
import { DirectNumber } from "@/components/direct-edit/direct-number";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { recommendedByLabel } from "@/components/fields/labels";
import { LinkedSection } from "@/components/links/linked-section";
import { OpenMusicLink } from "@/components/music/external-link-actions";
import { usePersonNames } from "@/components/people-places/use-person-names";
import type { Item } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { t } from "@/i18n";

import { HERO_TITLE_CLASS, HeroChips, HeroCover, HeroStars, ItemHero } from "./item-hero";
import { isRecommended } from "./item-picks";
import { ItemQuickActions, StatusTabs } from "./item-quick-actions";
import {
  itemCoverSrc,
  itemDomain,
  quickStatusOptions,
  ratingApplies,
  statusChipLabel,
  type ReadContext,
} from "./item-read-model";
import { musicLinkIssue, parseReleaseYear } from "./music-fields";
import { RecommenderSheet } from "./recommender-sheet";
import { RecommendedBy, starsMessage } from "./work-header";
import { WorkImpressions } from "./work-read-view";

export type MusicReadViewProps = {
  /** An artist or a track. */
  item: Item;
  /** h1 on the page, h2 in the desktop split panel. */
  headingLevel: 1 | 2;
  /** Reads the item back after a write. Return its promise: a field then closes on its new value. */
  onReload(): Promise<void>;
  onDelete(): void;
};

/** An artist's or a track's page: read, and edited where it is read (028 stage 3). */
export function MusicReadView(props: MusicReadViewProps) {
  return (
    <DirectEditScope
      key={props.item.id}
      owner={{ kind: "item", id: props.item.id }}
      onSaved={props.onReload}
    >
      <MusicPage {...props} />
    </DirectEditScope>
  );
}

function MusicPage({ item, headingLevel, onDelete }: MusicReadViewProps) {
  const { open, save } = useDirectEdit();
  const [recommenderOpen, setRecommenderOpen] = useState(false);
  // 017: « Conseillé par » shows the person's current name.
  const shown = withPersonNames(item, usePersonNames());
  const { id, type, status } = item;
  const today = localCalendarDate();
  const openRecommender = () => setRecommenderOpen(true);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <MusicHeader
          item={shown}
          ctx={{
            todayKey: today,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }}
          headingLevel={headingLevel}
          onRecommender={openRecommender}
        />
        <EditHint />
      </div>

      {status === null ? null : (
        <ItemQuickActions>
          <div data-field="status" data-pattern="choice">
            <StatusTabs
              options={quickStatusOptions(item)}
              value={status}
              onChange={(next) => void save(statusEdit(id, next, today), t("edit.saved.status"))}
            />
          </div>
        </ItemQuickActions>
      )}

      <WorkImpressions item={item} />
      <MusicSettings item={item} />
      <AddLine
        fields={emptyFields(shown, (field) =>
          field === "recommendedBy" ? openRecommender() : open(field),
        )}
      />

      <LinkedSection target={{ kind: "item", id }} itemType={type} direct />

      <div>
        <button
          type="button"
          onClick={() => onDelete()}
          data-testid="detail-delete"
          className="-ml-3 inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-sourdine hover:bg-brume hover:text-encre"
        >
          {t("action.delete")}
        </button>
      </div>

      <RecommenderSheet
        item={item}
        open={recommenderOpen}
        onClose={() => setRecommenderOpen(false)}
      />
    </div>
  );
}

/** Cover, title, a track's artist, « Conseillé par », chip and stars. */
function MusicHeader({
  item,
  ctx,
  headingLevel,
  onRecommender,
}: {
  /** With the current names of its people (`withPersonNames`). */
  item: Item;
  ctx: ReadContext;
  headingLevel: 1 | 2;
  onRecommender(): void;
}) {
  const { save } = useDirectEdit();
  const { id, type, title, rating } = item;
  const artist = type === "music_artist";
  return (
    <ItemHero
      cover={
        <HeroCover type={type} title={title} src={itemCoverSrc(item)} className="self-start" />
      }
      stars={
        ratingApplies(item) ? (
          <HeroStars
            value={rating}
            onChange={(next) =>
              void save(
                itemEdit(id, () => ({ rating: next })),
                starsMessage(rating, next),
              )
            }
          />
        ) : null
      }
    >
      <div className="flex w-full flex-col items-start">
        <div className="w-full">
          <DirectText
            field="title"
            name={t(artist ? "edit.name.artistName" : "edit.name.title")}
            as={headingLevel === 1 ? "h1" : "h2"}
            value={title}
            rules={TEXT_RULES.item.title!}
            className={HERO_TITLE_CLASS}
            edit={(value) => itemEdit(id, () => ({ title: value ?? "" }))}
            messages={
              artist
                ? {
                    changed: t("edit.saved.artistName"),
                    blank: t("edit.artistName.blank"),
                    tooLong: t("edit.artistName.tooLong"),
                  }
                : { changed: t("edit.saved.title"), tooLong: t("validation.titleTooLong") }
            }
          />
          <UnfinishedOffer field="title" />
        </div>
        {artist ? null : <TrackArtist item={item} />}
        <RecommendedBy item={item} onOpen={onRecommender} />
      </div>
      <HeroChips domain={itemDomain(item)} status={statusChipLabel(item, ctx)} notOwned={false} />
    </ItemHero>
  );
}

/** « Daft Punk » under the title. A track always has one. */
function TrackArtist({ item: { id, artist } }: { item: Item }) {
  return (
    <div className="w-full">
      <DirectText
        field="artist"
        name={t("edit.name.artist")}
        value={artist}
        rules={TEXT_RULES.item.artist!}
        className="text-base leading-snug font-medium text-sourdine"
        edit={(value) => itemEdit(id, () => ({ artist: value }))}
        messages={{
          changed: t("edit.saved.artist"),
          blank: t("edit.artist.blank"),
          tooLong: t("validation.textTooLong"),
        }}
      />
      <UnfinishedOffer field="artist" />
    </div>
  );
}

const LINKS = [
  {
    field: "spotify",
    key: "spotifyUrl",
    label: () => t("music.external.spotify"),
    name: () => t("edit.name.spotify"),
    opens: () => t("music.external.openSpotify"),
  },
  {
    field: "soundcloud",
    key: "soundcloudUrl",
    label: () => t("music.external.soundcloud"),
    name: () => t("edit.name.soundcloud"),
    opens: () => t("music.external.openSoundCloud"),
  },
] as const;

const blank = (text: string | null) => (text?.trim() ?? "") === "";

/** The ring of the open field stays clear of its label, above it. */
const OPEN_LINE = "has-data-open:pt-1.5";

/** « Rangement »: a track's album and year, then where to listen. */
function MusicSettings({ item }: { item: Item }) {
  const { openField } = useDirectEdit();
  const { id, type, album, releaseYear } = item;
  const track = type === "music_track";
  const shows = (field: string, empty: boolean) => !empty || openField === field;
  return (
    <>
      <SettingsSection>
        {track && shows("album", blank(album)) ? (
          <SettingsLine field="album" label={t("field.album")}>
            <div className={OPEN_LINE}>
              <DirectText
                field="album"
                name={t("edit.name.album")}
                value={album}
                rules={TEXT_RULES.item.album!}
                className="text-base leading-snug"
                placeholder={t("field.album")}
                edit={(value) => itemEdit(id, () => ({ album: value }))}
                messages={{
                  changed: t("edit.saved.album"),
                  added: t("edit.added.album"),
                  removed: t("edit.removed.album"),
                  tooLong: t("validation.textTooLong"),
                }}
              />
            </div>
          </SettingsLine>
        ) : null}
        {track && shows("year", releaseYear === null) ? (
          <SettingsLine field="year" label={t("field.releaseYear")}>
            {/* The weight of the other values. */}
            <div className={`${OPEN_LINE} [&_*]:font-normal`}>
              <ReleaseYear item={item} />
            </div>
          </SettingsLine>
        ) : null}
        {LINKS.map(({ field, key, label, name, opens }) => {
          const url = blank(item[key]) ? null : item[key];
          if (!shows(field, url === null)) return null;
          return (
            <SettingsLine key={field} field={field} label={label()}>
              <DirectLink
                field={field}
                name={name()}
                url={url}
                check={musicLinkIssue}
                edit={(next) => itemEdit(id, () => ({ [key]: next }))}
                messages={{
                  changed: t("edit.saved.link"),
                  added: t("edit.added.link"),
                  removed: t("edit.removed.link"),
                }}
              >
                <OpenMusicLink url={url} label={opens()} />
              </DirectLink>
            </SettingsLine>
          );
        })}
      </SettingsSection>
      {track ? <UnfinishedOffer field="album" /> : null}
      {LINKS.map(({ field }) => (
        <UnfinishedOffer key={field} field={field} />
      ))}
    </>
  );
}

function ReleaseYear({ item: { id, releaseYear } }: { item: Item }) {
  const { apply, show } = useDirectEdit();
  return (
    <DirectNumber
      field="year"
      name={t("edit.name.year")}
      value={releaseYear}
      read={String}
      parse={parseReleaseYear}
      onCommit={async (next) => {
        const undo = await apply(itemEdit(id, () => ({ releaseYear: next })));
        if (undo === null) return;
        const said =
          next === null
            ? "edit.removed.year"
            : releaseYear === null
              ? "edit.added.year"
              : "edit.saved.year";
        show(undo, t(said));
      }}
    />
  );
}

/** The « + » line of FR-040, in its order: the first four, then what « Autres… » unfolds. */
function emptyFields(item: Item, onOpen: (field: string) => void): AddField[] {
  const track = item.type === "music_track";
  const all = [
    { field: "notes", label: t("edit.label.notes"), empty: blank(item.notes) },
    { field: "recommendedBy", label: recommendedByLabel(), empty: !isRecommended(item) },
    { field: "album", label: t("field.album"), empty: track && blank(item.album) },
    { field: "year", label: t("field.releaseYear"), empty: track && item.releaseYear === null },
    { field: "spotify", label: t("field.spotifyUrl"), empty: blank(item.spotifyUrl) },
    { field: "soundcloud", label: t("field.soundcloudUrl"), empty: blank(item.soundcloudUrl) },
  ];
  return all
    .filter(({ empty }) => empty)
    .map(({ field, label }) => ({
      field,
      label,
      // Only the first letter: « lien Spotify ».
      name: label.charAt(0).toLocaleLowerCase("fr") + label.slice(1),
      onOpen: () => onOpen(field),
    }));
}
