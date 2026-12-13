import type { PeoplePlacesUseCases } from "@/application/people-places/people-places-use-cases";
import type { EntityGroupId } from "@/application/people-places/person-groups";
import type { NamedEntityKind, PeoplePlacesErrorCode } from "@/domain/named-entity";
import { PERSON_NAME_MAX } from "@/domain/person";
import { PLACE_NAME_MAX } from "@/domain/place";
import type { MessageKey, PluralMessageBase } from "@/i18n";

/** The words and routes of the Personnes and Lieux screens (017 ui-routes), one per kind. */
export type EntityConfig = {
  kind: NamedEntityKind;
  listHref: string;
  href: (id: string) => string;
  nameMax: number;
  titleKey: MessageKey;
  countKey: PluralMessageBase;
  addKey: MessageKey;
  addTitleKey: MessageKey;
  searchKey: MessageKey;
  emptyKey: MessageKey;
  noMatchKey: MessageKey;
  pageEmptyKey: MessageKey;
  notFoundKey: MessageKey;
  deletedKey: MessageKey;
  notePlaceholderKey: MessageKey;
  nameTooLongKey: MessageKey;
  groupKeys: Partial<Record<EntityGroupId, MessageKey>>;
  /** `person` / `place`: prefix of the test ids (`person-row`, `place-page`…). */
  testId: NamedEntityKind;
  useCases: (all: PeoplePlacesUseCases) => PeoplePlacesUseCases["people"];
};

const SHARED_GROUPS: Partial<Record<EntityGroupId, MessageKey>> = {
  linked: "people.group.linked",
  achievement: "people.group.achievement",
  code_project: "people.group.code_project",
};

export const PERSON_CONFIG: EntityConfig = {
  kind: "person",
  listHref: "/people",
  href: (id) => `/people/${id}`,
  nameMax: PERSON_NAME_MAX,
  titleKey: "people.title",
  countKey: "people.count",
  addKey: "people.add",
  addTitleKey: "people.add.title",
  searchKey: "people.search",
  emptyKey: "people.empty",
  noMatchKey: "people.noMatch",
  pageEmptyKey: "people.page.empty",
  notFoundKey: "people.notFound",
  deletedKey: "people.deleted",
  notePlaceholderKey: "people.field.notePlaceholder",
  nameTooLongKey: "people.error.name_too_long",
  groupKeys: {
    souvenir: "people.group.souvenir",
    recommended_by: "people.group.recommended_by",
    loaned_to: "people.group.loaned_to",
    ...SHARED_GROUPS,
  },
  testId: "person",
  useCases: (all) => all.people,
};

export const PLACE_CONFIG: EntityConfig = {
  kind: "place",
  listHref: "/places",
  href: (id) => `/places/${id}`,
  nameMax: PLACE_NAME_MAX,
  titleKey: "places.title",
  countKey: "places.count",
  addKey: "places.add",
  addTitleKey: "places.add.title",
  searchKey: "places.search",
  emptyKey: "places.empty",
  noMatchKey: "places.noMatch",
  pageEmptyKey: "places.page.empty",
  notFoundKey: "places.notFound",
  deletedKey: "places.deleted",
  notePlaceholderKey: "places.field.notePlaceholder",
  nameTooLongKey: "places.error.name_too_long",
  groupKeys: { souvenir: "places.group.souvenir", ...SHARED_GROUPS },
  testId: "place",
  useCases: (all) => all.places,
};

export const entityConfig = (kind: NamedEntityKind): EntityConfig =>
  kind === "person" ? PERSON_CONFIG : PLACE_CONFIG;

/** French message of a people/places write that could not be saved. */
export function entityErrorKey(
  config: EntityConfig,
  code: PeoplePlacesErrorCode | "save_failed",
): MessageKey {
  switch (code) {
    case "name_required":
      return "people.error.name_required";
    case "name_too_long":
      return config.nameTooLongKey;
    case "note_too_long":
      return "people.error.note_too_long";
    default:
      return "people.error.generic";
  }
}

/** Two letters of a name for its tile (« Camille Durand » → « CD », « léa » → « L »). */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/[\s\-’']+/u)
    .filter((word) => /\p{L}|\p{N}/u.test(word));
  const letters = words
    .slice(0, 2)
    .map((word) => Array.from(word.replace(/^[^\p{L}\p{N}]+/u, ""))[0] ?? "");
  return letters.join("").toLocaleUpperCase("fr") || "?";
}
