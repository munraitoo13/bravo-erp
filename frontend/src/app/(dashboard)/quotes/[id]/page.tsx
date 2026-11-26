"use client";

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ExternalLink, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  CATEGORY_LABELS_PT_BR,
  QUOTE_STATUS_LABELS_PT_BR,
  formatCentsToBrl,
  formatDatePtBr,
  formatDateTimePtBr,
} from "@/lib/formatters";
import {
  isQuoteOwnerItem,
  isQuoteOwnerResponse,
  type QuoteStatus,
} from "@/types/api";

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

export default function QuoteDetailPage(): React.JSX.Element {
  const params = useParams<{ id: string }>();
  const quoteId = params.id;
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const quoteQuery = useQuery({
    queryKey: ["quote", quoteId],
    queryFn: () => quotesApi.getById(quoteId),
    enabled: Boolean(user && quoteId),
  });

  const sendMutation = useMutation({
    mutationFn: () => quotesApi.send(quoteId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      toast.success("Proposta enviada ao cliente.");
    },
    onError: (err) => toastProblemError(err, "Erro ao enviar proposta"),
  });

  const approveMutation = useMutation({
    mutationFn: () => quotesApi.approveByOwner(quoteId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success("Proposta aprovada. Estoque reservado e O.S. gerada.");
    },
    onError: (err) =>
      toastProblemError(err, "Não foi possível aprovar a proposta"),
  });

  const cancelMutation = useMutation({
    mutationFn: () => quotesApi.cancel(quoteId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.info("Proposta cancelada.");
    },
    onError: (err) => toastProblemError(err, "Erro ao cancelar proposta"),
  });

  if (quoteQuery.isLoading || !quoteQuery.data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64 bg-zinc-800" />
        <Skeleton className="h-64 w-full bg-zinc-800" />
      </div>
    );
  }

  const quote = quoteQuery.data;
  const ownerQuote = isQuoteOwnerResponse(quote) ? quote : null;

  return (
    <div className="space-y-8">
      {/* Top Bar */}
      <div className="space-y-4">
        <Link
          href="/quotes"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="size-3.5" />
          <span>Propostas</span>
        </Link>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
                {quote.customer.name}
              </h1>
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                <span
                  className={`size-1.5 rounded-full ${getQuoteStatusDotClass(quote.status)}`}
                />
                {QUOTE_STATUS_LABELS_PT_BR[quote.status]}
              </span>
              <span className="text-xs text-zinc-500 tabular-nums">
                v{quote.version}
              </span>
            </div>
            <p className="text-xs text-zinc-500 tabular-nums">
              {quote.customer.document_cpf_cnpj} · Validade:{" "}
              {formatDatePtBr(quote.valid_until)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/p/${quote.public_token}`}>
              <Button
                variant="outline"
                size="sm"
                className="h-8 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs gap-1.5"
              >
                <ExternalLink className="size-3.5" />
                Portal do cliente
              </Button>
            </Link>

            {quote.work_order_id && (
              <Link href={`/work-orders/${quote.work_order_id}`}>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs"
                >
                  Abrir O.S.
                </Button>
              </Link>
            )}

            {quote.pdf_download_url && (
              <a
                href={quote.pdf_download_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs gap-1.5"
                >
                  <FileDown className="size-3.5" />
                  Baixar PDF
                </Button>
              </a>
            )}

            {quote.pdf_sha256_hash && (
              <Link href={`/verify/${quote.pdf_sha256_hash}`}>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs"
                >
                  Verificar certificado
                </Button>
              </Link>
            )}

            {isOwner && quote.status === "DRAFT" && (
              <Button
                size="sm"
                disabled={sendMutation.isPending}
                onClick={() => sendMutation.mutate()}
                className="h-8 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium"
              >
                Enviar ao cliente
              </Button>
            )}

            {isOwner && quote.status === "SENT" && (
              <Button
                size="sm"
                disabled={approveMutation.isPending}
                onClick={() => approveMutation.mutate()}
                className="h-8 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium"
              >
                Aprovar proposta
              </Button>
            )}

            {isOwner &&
              ["DRAFT", "SENT", "APPROVED"].includes(quote.status) && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cancelMutation.isPending}
                  onClick={() => cancelMutation.mutate()}
                  className="h-8 border-red-500/30 bg-transparent text-red-400 hover:bg-red-500/10 hover:text-red-300 text-xs"
                >
                  Cancelar
                </Button>
              )}
          </div>
        </div>
      </div>

      {/* Line Items & Financial Totals */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Itens da proposta ({quote.items.length})
          </h2>

          <div className="flex flex-wrap items-center gap-5 text-xs tabular-nums">
            {ownerQuote && (
              <>
                <span className="text-zinc-400">
                  Custo{" "}
                  <strong className="text-zinc-200 font-medium">
                    {formatCentsToBrl(ownerQuote.total_cost_cents)}
                  </strong>
                </span>
                <span className="text-zinc-400">
                  Margem{" "}
                  <strong className="text-emerald-400 font-medium">
                    {Number(ownerQuote.margin_percent).toFixed(1)}%
                  </strong>
                </span>
              </>
            )}
            <span className="text-zinc-400">
              Total{" "}
              <strong className="text-sm text-zinc-50 font-semibold">
                {formatCentsToBrl(quote.total_sale_cents)}
              </strong>
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-b border-white/[0.06] hover:bg-transparent">
                <TableHead className="text-xs font-medium text-zinc-400 h-10 px-5">
                  Código
                </TableHead>
                <TableHead className="text-xs font-medium text-zinc-400 h-10">
                  Descrição
                </TableHead>
                <TableHead className="text-xs font-medium text-zinc-400 h-10">
                  Categoria
                </TableHead>
                <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                  Qtd.
                </TableHead>
                {ownerQuote && (
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                    Custo unit.
                  </TableHead>
                )}
                <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                  Venda unit.
                </TableHead>
                <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right pr-5">
                  Subtotal
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quote.items.map((item) => (
                <TableRow
                  key={item.id}
                  className="border-b border-white/[0.05] hover:bg-white/[0.02]"
                >
                  <TableCell className="font-mono text-xs text-zinc-300 px-5">
                    {item.sku}
                  </TableCell>
                  <TableCell className="text-xs font-medium text-zinc-100">
                    {item.name_pt_br}
                  </TableCell>
                  <TableCell className="text-xs text-zinc-400">
                    {CATEGORY_LABELS_PT_BR[item.category]}
                  </TableCell>
                  <TableCell className="text-right text-xs font-medium text-zinc-200 tabular-nums">
                    {item.quantity}
                  </TableCell>
                  {ownerQuote && (
                    <TableCell className="text-right text-xs text-zinc-500 tabular-nums">
                      {isQuoteOwnerItem(item)
                        ? formatCentsToBrl(item.unit_cost_cents)
                        : "—"}
                    </TableCell>
                  )}
                  <TableCell className="text-right text-xs text-zinc-300 tabular-nums">
                    {formatCentsToBrl(item.unit_sale_cents)}
                  </TableCell>
                  <TableCell className="text-right text-xs font-medium text-zinc-100 tabular-nums pr-5">
                    {formatCentsToBrl(item.line_total_sale_cents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      {/* History */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06]">
          <h2 className="text-sm font-semibold text-zinc-100">
            Histórico de alterações
          </h2>
        </div>

        {quote.audit_logs.length === 0 ? (
          <div className="p-6 text-xs text-zinc-500">
            Nenhum evento registrado.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {quote.audit_logs.map((log) => (
              <div
                key={log.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-[11px] font-medium text-zinc-200">
                      {log.action}
                    </span>
                    <span className="text-zinc-500">
                      Origem: {log.actor_ip ?? "sistema"}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-zinc-500 truncate">
                    {log.previous_state
                      ? `${JSON.stringify(log.previous_state)} → `
                      : ""}
                    {JSON.stringify(log.new_state)}
                  </p>
                </div>
                <span className="text-zinc-500 tabular-nums shrink-0">
                  {formatDateTimePtBr(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
