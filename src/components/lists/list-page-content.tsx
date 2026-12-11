"use client";

import { notFound } from "next/navigation";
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

export function isListRoute(value: string): value is ListRoute {
  return value in ROUTE_TO_TYPE;
}

export type ListPageContentProps = {
  route: ListRoute;
};

/** `/lists/[type]`: the calm list of one item type (see ListScreen). */
export function ListPageContent({ route }: ListPageContentProps) {
  const itemType = ROUTE_TO_TYPE[route];
  return <ListScreen key={itemType} itemType={itemType} />;
}

export function ListPageFromParam({ routeParam }: { routeParam: string | undefined }) {
  const route = typeof routeParam === "string" && isListRoute(routeParam) ? routeParam : null;
  if (route === null) notFound();
  return <ListPageContent route={route} />;
}
