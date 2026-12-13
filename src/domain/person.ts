import type { z } from "zod";

import { createNamedEntityModel, type NamedEntity } from "./named-entity";

/** A person in the user's life (017): a name, an optional note. Not a contact. */
export type Person = NamedEntity;

export const PERSON_NAME_MAX = 100;

const model = createNamedEntityModel(PERSON_NAME_MAX);

export const personSchema = model.schema;
export const personWireSchema = model.wireSchema;
export type PersonWire = z.infer<typeof personWireSchema>;

export const cleanPersonName = model.cleanName;
export const personToWire = model.toWire;
export const wireToPerson = model.fromWire;
export const mergePerson = model.merge;
export const validatePerson = model.validate;
