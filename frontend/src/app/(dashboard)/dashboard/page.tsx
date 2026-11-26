"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { quotesApi, workOrdersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  QUOTE_STATUS_LABELS_PT_BR,
  WORK_ORDER_STATUS_LABELS_PT_BR,
  formatCentsToBrl,
  formatDatePtBr,
} from "@/lib/formatters";
import {
  isQuoteOwnerResponse,
  type QuoteStatus,
  type WorkOrderStatus,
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

function getWorkOrderStatusDotClass(status: WorkOrderStatus): string {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-400";
    case "IN_FIELD":
    case "SCHEDULED":
      return "bg-sky-400";
    case "CANCELED":
      return "bg-red-400";
    default:
      return "bg-zinc-500";
  }
}

export default function DashboardPage(): React.JSX.Element {
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const quotesQuery = useQuery({
    queryKey: ["quotes"],
    queryFn: () => quotesApi.list(),
    enabled: Boolean(user),
  });

  const workOrdersQuery = useQuery({
    queryKey: ["work-orders"],
    queryFn: () => workOrdersApi.list(),
    enabled: Boolean(user),
  });

  const warrantiesQuery = useQuery({
    queryKey: ["warranties-expiring"],
    queryFn: () => workOrdersApi.listExpiringWarranties(),
    enabled: Boolean(user) && isOwner,
  });

  const quotes = quotesQuery.data ?? [];
  const workOrders = workOrdersQuery.data ?? [];
  const expiringWarranties = warrantiesQuery.data ?? [];

  const totalQuotedCents = quotes.reduce(
    (acc, q) => acc + q.total_sale_cents,
    0
  );
  const approvedQuotes = quotes.filter((q) =>
    ["APPROVED", "IN_PROGRESS", "COMPLETED"].includes(q.status)
  );
  const approvedRevenueCents = approvedQuotes.reduce(
    (acc, q) => acc + q.total_sale_cents,
    0
  );

  const ownerQuotes = quotes.filter(isQuoteOwnerResponse);
  const totalOwnerSaleCents = ownerQuotes.reduce(
    (acc, q) => acc + q.total_sale_cents,
    0
  );
  const totalOwnerCostCents = ownerQuotes.reduce(
    (acc, q) => acc + q.total_cost_cents,
    0
  );
  const weightedMarginPercent =
    totalOwnerSaleCents > 0
      ? ((totalOwnerSaleCents - totalOwnerCostCents) / totalOwnerSaleCents) *
        100
      : 0;

  const activeWorkOrdersCount = workOrders.filter(
    (wo) => wo.status !== "COMPLETED" && wo.status !== "CANCELED"
  ).length;

  return (
    <div className="space-y-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Painel
          </h1>
          <p className="text-sm text-zinc-400">
            Resumo de propostas, ordens de serviço e garantias.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link href="/sizing">
            <Button
              variant="outline"
              className="h-9 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs font-medium"
            >
              Dimensionamento
            </Button>
          </Link>
          <Link href="/quotes/new">
            <Button className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium gap-1.5">
              <Plus className="size-3.5" />
              Nova proposta
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-4 ${
          isOwner ? "lg:grid-cols-4" : "lg:grid-cols-3"
        }`}
      >
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-2">
          <span className="block text-xs font-medium text-zinc-400">
            Volume orçado
          </span>
          <div className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {quotesQuery.isLoading ? (
              <Skeleton className="h-8 w-28 bg-zinc-800" />
            ) : (
              formatCentsToBrl(totalQuotedCents)
            )}
          </div>
          <p className="text-xs text-zinc-500">
            {quotes.length} proposta(s) registrada(s)
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-2">
          <span className="block text-xs font-medium text-zinc-400">
            Receita aprovada
          </span>
          <div className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {quotesQuery.isLoading ? (
              <Skeleton className="h-8 w-28 bg-zinc-800" />
            ) : (
              formatCentsToBrl(approvedRevenueCents)
            )}
          </div>
          <p className="text-xs text-zinc-500">
            {approvedQuotes.length} projeto(s) aprovado(s)
          </p>
        </div>

        {isOwner && (
          <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-2">
            <span className="block text-xs font-medium text-zinc-400">
              Margem média
            </span>
            <div className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
              {quotesQuery.isLoading ? (
                <Skeleton className="h-8 w-20 bg-zinc-800" />
              ) : (
                `${weightedMarginPercent.toFixed(1)}%`
              )}
            </div>
            <p className="text-xs text-zinc-500 tabular-nums">
              Lucro bruto de{" "}
              {formatCentsToBrl(totalOwnerSaleCents - totalOwnerCostCents)}
            </p>
          </div>
        )}

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-2">
          <span className="block text-xs font-medium text-zinc-400">
            Ordens em aberto
          </span>
          <div className="text-2xl font-semibold tracking-tight text-zinc-50 tabular-nums">
            {workOrdersQuery.isLoading ? (
              <Skeleton className="h-8 w-16 bg-zinc-800" />
            ) : (
              activeWorkOrdersCount
            )}
          </div>
          <p className="text-xs text-zinc-500">
            {workOrders.length} ordem(ns) no total
          </p>
        </div>
      </div>

      {/* Expiring Warranties (Owner Only, Shown Only When Alerts Exist) */}
      {isOwner && expiringWarranties.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-zinc-100">
                Garantias próximas do vencimento
              </h2>
              <p className="text-xs text-zinc-400">
                Instalações com manutenção preventiva recomendada antes de
                completar 12 meses.
              </p>
            </div>
            <Link
              href="/vault"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
            >
              <span>Abrir garantias</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {expiringWarranties.map((item) => (
              <div
                key={item.work_order_id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/[0.02] transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-medium text-zinc-100">
                      {item.customer_name}
                    </span>
                    <span className="text-xs font-medium text-amber-400 tabular-nums">
                      Vence em {item.days_until_expiration} dia(s)
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500">
                    Garantia até {formatDatePtBr(item.warranty_expires_at)} ·{" "}
                    {item.customer_phone_whatsapp} ·{" "}
                    {item.installed_serials_count} equipamento(s)
                  </p>
                </div>

                <Link
                  href={`/work-orders/${item.work_order_id}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
                >
                  <span>Ver O.S.</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Two-Column Operational Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Proposals */}
        <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-100">
              Propostas recentes
            </h2>
            <Link
              href="/quotes"
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <span>Ver todas</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {quotesQuery.isLoading ? (
            <div className="p-5 space-y-3">
              <Skeleton className="h-12 w-full bg-zinc-800" />
              <Skeleton className="h-12 w-full bg-zinc-800" />
            </div>
          ) : quotes.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              Nenhuma proposta registrada.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {quotes.slice(0, 5).map((quote) => (
                <div
                  key={quote.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-medium text-zinc-100 truncate">
                        {quote.customer.name}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                        <span
                          className={`size-1.5 rounded-full ${getQuoteStatusDotClass(quote.status)}`}
                        />
                        {QUOTE_STATUS_LABELS_PT_BR[quote.status]}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 tabular-nums">
                      {formatCentsToBrl(quote.total_sale_cents)}
                      {isQuoteOwnerResponse(quote) && (
                        <span>
                          {" "}
                          · Margem {Number(quote.margin_percent).toFixed(1)}%
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <Link
                      href={`/p/${quote.public_token}`}
                      className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
                    >
                      Portal
                    </Link>
                    <Link
                      href={`/quotes/${quote.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-200 hover:text-white transition-colors"
                    >
                      <span>Abrir</span>
                      <ArrowRight className="size-3" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Field Work Orders */}
        <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-100">
              Ordens de serviço
            </h2>
            <Link
              href="/work-orders"
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              <span>Ver todas</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>

          {workOrdersQuery.isLoading ? (
            <div className="p-5 space-y-3">
              <Skeleton className="h-12 w-full bg-zinc-800" />
              <Skeleton className="h-12 w-full bg-zinc-800" />
            </div>
          ) : workOrders.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              Nenhuma ordem de serviço ativa.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {workOrders.slice(0, 5).map((wo) => {
                const checkedSteps = wo.checklist_json.filter(
                  (s) => s.is_checked
                ).length;
                const totalSteps = wo.checklist_json.length;
                return (
                  <div
                    key={wo.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="text-sm font-medium text-zinc-100 truncate">
                          {wo.customer.name}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                          <span
                            className={`size-1.5 rounded-full ${getWorkOrderStatusDotClass(wo.status)}`}
                          />
                          {WORK_ORDER_STATUS_LABELS_PT_BR[wo.status]}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 tabular-nums">
                        Checklist {checkedSteps}/{totalSteps} ·{" "}
                        {wo.installation_photos_keys.length} foto(s) ·{" "}
                        {wo.installed_serials.length} serial(is)
                      </p>
                    </div>

                    <Link
                      href={`/work-orders/${wo.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-zinc-200 hover:text-white transition-colors shrink-0"
                    >
                      <span>Abrir</span>
                      <ArrowRight className="size-3" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
