"use client";

import { notFound, useParams } from "next/navigation";
import { Suspense } from "react";
import { ItemDetailScreen } from "@/components/items/item-detail-screen";

/** Item detail (016 US6). `?edit=1` opens the form of the types that still have one (028). */
export default function ItemDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : null;
  if (id === null) notFound();

  return (
    <Suspense fallback={<main className="p-4" aria-busy="true" />}>
      <ItemDetailScreen key={id} id={id} />
    </Suspense>
  );
}
