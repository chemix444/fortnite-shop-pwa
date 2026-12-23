import React, { Suspense } from "react";
import { ItemDetailPage } from "@/components/ItemDetailPage";

function ItemPageFallback() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#090d16]">
      <div className="h-14 border-b border-white/10 bg-[#090d16]/80" />
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-4 px-3 pt-4 sm:px-4">
        <div className="skeleton-shimmer aspect-[16/10] w-full rounded-3xl" />
        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-16 w-16 rounded-2xl" />
          ))}
        </div>
        <div className="skeleton-shimmer h-28 w-full rounded-3xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-20 rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ItemPage() {
  return (
    <Suspense fallback={<ItemPageFallback />}>
      <ItemDetailPage />
    </Suspense>
  );
}
