"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  Copy,
  ExternalLink,
  MoreHorizontal,
  Plus,
  Send,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
import { SimpleSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { quotesApi, toastProblemError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  QUOTE_STATUS_LABELS_PT_BR,
  formatCentsToBrl,
  formatDatePtBr,
} from "@/lib/formatters";
import { type QuoteStatus, isQuoteOwnerResponse } from "@/types/api";

function getQuoteStatusDotClass(status: QuoteStatus): string {
  switch (status) {
    case "APPROVED":
    case "COMPLETED":
      return "bg-emerald-400";
    case "IN_PROGRESS":
    case "SENT":
      return "bg-sky-400";
    case "CANCELED":
    case "EXPIRED":
      return "bg-red-400";
    default:
      return "bg-zinc-500";
  }
}

export default function QuotesListPage(): React.JSX.Element {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const quotesQuery = useInfiniteQuery({
    queryKey: ["quotes", "page", statusFilter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      quotesApi.listPage({
        status:
          statusFilter === "ALL" ? undefined : (statusFilter as QuoteStatus),
        limit: 25,
        cursor: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: Boolean(user),
  });

  const sendQuoteMutation = useMutation({
    mutationFn: (quoteId: string) => quotesApi.send(quoteId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      toast.success("Proposta enviada ao cliente.");
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao enviar proposta");
    },
  });

  const cancelQuoteMutation = useMutation({
    mutationFn: (quoteId: string) => quotesApi.cancel(quoteId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.info("Proposta cancelada e eventual estoque reservado liberado.");
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao cancelar proposta");
    },
  });

  const copyPublicLink = (token: string): void => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/p/${token}`;
    void navigator.clipboard.writeText(url);
    toast.success("Link do cliente copiado.");
  };

  const quotes = quotesQuery.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Propostas
          </h1>
          <p className="text-sm text-zinc-400">
            Orçamentos comerciais, links de aprovação e reservas de estoque.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <SimpleSelect
            value={statusFilter}
            onValueChange={setStatusFilter}
            className="w-44 h-9 bg-[#111113]"
            options={[
              { value: "ALL", label: "Todos os status" },
              ...(Object.keys(QUOTE_STATUS_LABELS_PT_BR) as QuoteStatus[]).map(
                (st) => ({
                  value: st,
                  label: QUOTE_STATUS_LABELS_PT_BR[st],
                })
              ),
            ]}
          />

          <Link href="/quotes/new">
            <Button className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium gap-1.5">
              <Plus className="size-3.5" />
              Nova proposta
            </Button>
          </Link>
        </div>
      </div>

      {/* Table Container */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        {quotesQuery.isLoading ? (
          <div className="p-5">
            <Skeleton className="h-56 w-full bg-zinc-800" />
          </div>
        ) : quotes.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            Nenhuma proposta encontrada para o filtro selecionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-white/[0.06] hover:bg-transparent">
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 px-5">
                    Cliente
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Status
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Validade
                  </TableHead>
                  {isOwner && (
                    <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                      Custo
                    </TableHead>
                  )}
                  {isOwner && (
                    <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                      Margem
                    </TableHead>
                  )}
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                    Total
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right w-14 pr-5">
                    Ações
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {quotes.map((quote) => (
                  <TableRow
                    key={quote.id}
                    className="border-b border-white/[0.05] hover:bg-white/[0.02]"
                  >
                    <TableCell className="px-5">
                      <Link
                        href={`/quotes/${quote.id}`}
                        className="text-xs font-medium text-zinc-100 hover:text-white transition-colors block"
                      >
                        {quote.customer.name}
                      </Link>
                      <span className="text-[11px] text-zinc-500 tabular-nums">
                        {quote.items.length} item(ns) · v{quote.version}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                        <span
                          className={`size-1.5 rounded-full ${getQuoteStatusDotClass(quote.status)}`}
                        />
                        {QUOTE_STATUS_LABELS_PT_BR[quote.status]}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-zinc-400 tabular-nums">
                      {formatDatePtBr(quote.valid_until)}
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-right text-xs text-zinc-500 tabular-nums">
                        {isQuoteOwnerResponse(quote)
                          ? formatCentsToBrl(quote.total_cost_cents)
                          : "—"}
                      </TableCell>
                    )}
                    {isOwner && (
                      <TableCell className="text-right text-xs text-zinc-300 tabular-nums">
                        {isQuoteOwnerResponse(quote)
                          ? `${Number(quote.margin_percent).toFixed(1)}%`
                          : "—"}
                      </TableCell>
                    )}
                    <TableCell className="text-right text-xs font-medium text-zinc-100 tabular-nums">
                      {formatCentsToBrl(quote.total_sale_cents)}
                    </TableCell>
                    <TableCell className="text-right pr-5">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label="Ações da proposta"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 data-[popup-open]:bg-white/[0.08] data-[popup-open]:text-zinc-100 transition-colors outline-none"
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          className="w-48 border border-white/[0.08] bg-[#111113] p-1 text-zinc-200 shadow-none ring-0"
                        >
                          <DropdownMenuItem
                            render={<Link href={`/quotes/${quote.id}`} />}
                            className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                          >
                            <ArrowRight className="size-3.5 text-zinc-400" />
                            Abrir detalhes
                          </DropdownMenuItem>

                          {isOwner && quote.status === "DRAFT" && (
                            <DropdownMenuItem
                              disabled={sendQuoteMutation.isPending}
                              onClick={() => sendQuoteMutation.mutate(quote.id)}
                              className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                            >
                              <Send className="size-3.5 text-zinc-400" />
                              Enviar ao cliente
                            </DropdownMenuItem>
                          )}

                          <DropdownMenuItem
                            render={<Link href={`/p/${quote.public_token}`} />}
                            className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                          >
                            <ExternalLink className="size-3.5 text-zinc-400" />
                            Abrir portal público
                          </DropdownMenuItem>

                          <DropdownMenuItem
                            onClick={() => copyPublicLink(quote.public_token)}
                            className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                          >
                            <Copy className="size-3.5 text-zinc-400" />
                            Copiar link do cliente
                          </DropdownMenuItem>

                          {quote.work_order_id && (
                            <DropdownMenuItem
                              render={
                                <Link
                                  href={`/work-orders/${quote.work_order_id}`}
                                />
                              }
                              className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                            >
                              <Wrench className="size-3.5 text-zinc-400" />
                              Abrir Ordem de Serviço
                            </DropdownMenuItem>
                          )}

                          {quote.pdf_sha256_hash && (
                            <DropdownMenuItem
                              render={
                                <Link
                                  href={`/verify/${quote.pdf_sha256_hash}`}
                                />
                              }
                              className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                            >
                              <ShieldCheck className="size-3.5 text-zinc-400" />
                              Ver certificado
                            </DropdownMenuItem>
                          )}

                          {isOwner &&
                            ["DRAFT", "SENT", "APPROVED"].includes(
                              quote.status
                            ) && (
                              <>
                                <DropdownMenuSeparator className="bg-white/[0.06]" />
                                <DropdownMenuItem
                                  variant="destructive"
                                  disabled={cancelQuoteMutation.isPending}
                                  onClick={() =>
                                    cancelQuoteMutation.mutate(quote.id)
                                  }
                                  className="text-xs text-red-400 focus:bg-red-500/10 focus:text-red-300 cursor-pointer"
                                >
                                  <X className="size-3.5" />
                                  Cancelar proposta
                                </DropdownMenuItem>
                              </>
                            )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <LoadMoreFooter
          hasNextPage={quotesQuery.hasNextPage}
          isFetchingNextPage={quotesQuery.isFetchingNextPage}
          onLoadMore={() => void quotesQuery.fetchNextPage()}
          loadedCount={quotes.length}
          itemLabel="proposta(s)"
        />
      </section>
    </div>
  );
}
