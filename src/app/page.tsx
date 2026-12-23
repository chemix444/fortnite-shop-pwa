import React, { Suspense } from "react";
import { AppShell } from "@/components/AppShell";

function AppShellFallback() {
  return (
    <div className="min-h-dvh flex flex-col bg-[#090d16]">
      <div className="h-14 border-b border-white/10 bg-[#090d16]/80" />
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-3 pt-4 sm:px-4">
        <div className="skeleton-shimmer h-28 rounded-3xl" />
        <div className="skeleton-shimmer h-10 rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer aspect-[3/4] rounded-2xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<AppShellFallback />}>
      <AppShell />
    </Suspense>
  );
}
