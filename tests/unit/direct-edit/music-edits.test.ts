import { beforeEach, describe, expect, it } from "vitest";

import { itemEdit, recommenderEdit, statusEdit } from "@/application/direct-edit/work-edits";
import type { CreateItemExtra } from "@/application/items";
import { itemToWire, itemWireSchema, wireToItem, type Item, type ItemPatch } from "@/domain/item";
import { merge } from "@/domain/merge";

import { editWorld, TODAY } from "./fixtures";

/**
 * 028 T2870: on today's form, clearing the impressions, a link, the album, the year or the stars
 * of an artist or a track did nothing. On its page, it writes null, here and on the server.
 */
let world: ReturnType<typeof editWorld>;
beforeEach(() => {
  world = editWorld();
});

const ARTIST = {
  rating: 4,
  notes: "Vus à Nîmes.",
  spotifyUrl: "https://open.spotify.com/artist/daft",
  soundcloudUrl: "https://soundcloud.com/daft",
} satisfies CreateItemExtra;
const TRACK = {
  ...ARTIST,
  artist: "Daft Punk",
  album: "Discovery",
  releaseYear: 2001,
  status: "listened",
} satisfies CreateItemExtra;

const read = async (id: string): Promise<Item> => (await world.items.getItem(id))!;
const values = ({ fieldsUpdatedAt: _, ...rest }: Item) => rest;

const CLEARED: { type: "music_artist" | "music_track"; field: keyof ItemPatch }[] = [
  ...(["rating", "notes", "spotifyUrl", "soundcloudUrl"] as const).flatMap((field) => [
    { type: "music_artist" as const, field },
    { type: "music_track" as const, field },
  ]),
  { type: "music_track", field: "album" },
  { type: "music_track", field: "releaseYear" },
];

describe("a field cleared", () => {
  const create = (type: "music_artist" | "music_track") =>
    world.items.createItem(type, "One More Time", type === "music_track" ? TRACK : ARTIST);

  it.each(CLEARED)("$type.$field is null, alone, and « Annuler » brings it back", async (one) => {
    const item = await create(one.type);
    const applied = await world.edits.apply(itemEdit(item.id, () => ({ [one.field]: null })));
    const cleared = await read(item.id);
    expect(values(cleared)).toEqual({ ...values(item), [one.field]: null });
    const stamped = Object.entries(cleared.fieldsUpdatedAt).filter(
      ([field, stamp]) => stamp !== item.fieldsUpdatedAt[field],
    );
    expect(stamped.map(([field]) => field)).toEqual([one.field]);

    await world.edits.undo(applied!.undo);
    expect(values(await read(item.id))).toEqual(values(item));
  });

  it.each(CLEARED)("$type.$field is null on the server, then on another device", async (one) => {
    const item = await create(one.type);
    const other = editWorld();
    const onServer = itemToWire(item, "2026-12-22T10:00:00.000Z");
    await other.items.applyRemote([onServer]);
    await world.edits.apply(itemEdit(item.id, () => ({ [one.field]: null })));

    const pushed = itemWireSchema.parse(itemToWire(await read(item.id)));
    const merged = merge(onServer, pushed);
    expect(wireToItem(merged)[one.field]).toBeNull();
    await other.items.applyRemote([merged]);
    expect((await other.items.getItem(item.id))![one.field]).toBeNull();
  });
});

describe("the row the form stored (SC-010)", () => {
  const cases: { name: string; change: ItemPatch }[] = [
    { name: "the title", change: { title: "Aerodynamic" } },
    { name: "the artist", change: { artist: "Air" } },
    { name: "the album", change: { album: "Homework" } },
    { name: "the year", change: { releaseYear: 1997 } },
    { name: "the impressions", change: { notes: "Encore mieux en voiture." } },
    { name: "a link", change: { spotifyUrl: "https://open.spotify.com/track/1" } },
  ];

  it.each(cases)("$name", async ({ change }) => {
    const form = editWorld();
    const [item] = await Promise.all(
      [world, form].map(({ items }) => items.createItem("music_track", "One More Time", TRACK)),
    );
    await form.items.updateItem(item!.id, change);
    await world.edits.apply(itemEdit(item!.id, () => change));
    expect(await read(item!.id)).toEqual(await form.items.getItem(item!.id));
  });

  it("« À écouter » keeps the stars, and has no day", async () => {
    const track = await world.items.createItem("music_track", "One More Time", TRACK);
    const applied = await world.edits.apply(statusEdit(track.id, "to_listen", TODAY));
    expect(applied!.before).toEqual({ status: "listened" });
    expect(await read(track.id)).toMatchObject({ status: "to_listen", rating: 4 });
  });

  it("« Conseillé par » takes the text from before people away", async () => {
    const lea = await world.people.create({ name: "Léa" });
    const artist = await world.items.createItem("music_artist", "Air", { recommendedBy: "Paul" });
    const applied = await world.edits.apply(recommenderEdit(artist.id, lea.id));
    const set = await read(artist.id);
    expect([set.recommendedByPersonId, set.recommendedBy]).toEqual([lea.id, null]);
    await world.edits.undo(applied!.undo);
    expect(values(await read(artist.id))).toEqual(values(artist));
  });
});

it("a track never loses its artist", async () => {
  const track = await world.items.createItem("music_track", "One More Time", TRACK);
  for (const artist of ["", null])
    await expect(world.edits.apply(itemEdit(track.id, () => ({ artist })))).rejects.toThrow();
  expect((await read(track.id)).artist).toBe("Daft Punk");
});
