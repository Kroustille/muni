"use client";

import { ListScreen } from "@/components/lists/list-screen";
import type { ItemType } from "@/domain/item";

export type ListRoute = "shopping" | "books" | "movies" | "recipes" | "ideas";

const ROUTE_TO_TYPE: Record<ListRoute, ItemType> = {
  shopping: "shopping",
  books: "book",
  movies: "movie",
  recipes: "recipe",
  ideas: "idea",
};

export type ListPageContentProps = {
  route: ListRoute;
};

/**
 * `/lists/<route>`: the calm list of one item type (see ListScreen). One static page per route
 * (not a `[type]` segment), so the worker stores each on install and a tap on a list never waits
 * for the network (023 US3).
 */
export function ListPageContent({ route }: ListPageContentProps) {
  const itemType = ROUTE_TO_TYPE[route];
  return <ListScreen key={itemType} itemType={itemType} />;
}
