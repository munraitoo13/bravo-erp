"use client";

import React from "react";
import { Button } from "@/components/ui/button";

export function LoadMoreFooter({
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  loadedCount,
  itemLabel = "registros",
  standalone = false,
}: {
  readonly hasNextPage: boolean;
  readonly isFetchingNextPage: boolean;
  readonly onLoadMore: () => void;
  readonly loadedCount: number;
  readonly itemLabel?: string;
  readonly standalone?: boolean;
}): React.JSX.Element | null {
  if (!hasNextPage) {
    return null;
  }

  return (
    <div
      className={
        standalone
          ? "rounded-xl border border-white/[0.08] bg-[#111113] px-5 py-3.5 flex items-center justify-between gap-3"
          : "border-t border-white/[0.06] px-5 py-3.5 flex items-center justify-between gap-3"
      }
    >
      <span className="text-xs text-zinc-500 tabular-nums">
        Exibindo {loadedCount} {itemLabel}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isFetchingNextPage}
        onClick={onLoadMore}
        className="h-8 px-3.5 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-white/[0.05] hover:text-white text-xs"
      >
        {isFetchingNextPage ? "Carregando..." : "Carregar mais"}
      </Button>
    </div>
  );
}
