import type { z } from "zod";

import { createNamedEntityModel, type NamedEntity } from "./named-entity";

/** A place in the user's life (017): a name, an optional note. No coordinates, no map. */
export type Place = NamedEntity;

export const PLACE_NAME_MAX = 120;

const model = createNamedEntityModel(PLACE_NAME_MAX);

export const placeSchema = model.schema;
export const placeWireSchema = model.wireSchema;
export type PlaceWire = z.infer<typeof placeWireSchema>;

export const cleanPlaceName = model.cleanName;
export const placeToWire = model.toWire;
export const wireToPlace = model.fromWire;
export const mergePlace = model.merge;
export const validatePlace = model.validate;
