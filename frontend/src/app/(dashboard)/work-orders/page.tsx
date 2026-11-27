"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Camera, CheckCircle2, QrCode, ShieldCheck, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
import { SimpleSelect } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { workOrdersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  WORK_ORDER_STATUS_LABELS_PT_BR,
  formatDatePtBr,
} from "@/lib/formatters";
import type { WorkOrderStatus } from "@/types/api";

function getStatusIndicator(status: WorkOrderStatus): {
  readonly dotClass: string;
  readonly textClass: string;
} {
  if (status === "COMPLETED") {
    return { dotClass: "bg-emerald-400", textClass: "text-emerald-400" };
  }
  if (status === "IN_FIELD") {
    return { dotClass: "bg-sky-400", textClass: "text-sky-400" };
  }
  return { dotClass: "bg-amber-400", textClass: "text-amber-400" };
}

export default function WorkOrdersListPage(): React.JSX.Element {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const workOrdersQuery = useInfiniteQuery({
    queryKey: ["work-orders", "page", statusFilter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      workOrdersApi.listPage({
        status:
          statusFilter === "ALL"
            ? undefined
            : (statusFilter as WorkOrderStatus),
        limit: 25,
        cursor: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: Boolean(user),
  });

  const workOrders = workOrdersQuery.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            Ordens de Serviço
          </h1>
          <p className="text-sm text-zinc-400">
            Execução em campo, evidências fotográficas e registro de números de
            série.
          </p>
        </div>

        <SimpleSelect
          value={statusFilter}
          onValueChange={setStatusFilter}
          align="end"
          className="w-52 h-9 bg-[#09090B]"
          options={[
            { value: "ALL", label: "Todos os Status de O.S." },
            ...(
              Object.keys(WORK_ORDER_STATUS_LABELS_PT_BR) as WorkOrderStatus[]
            ).map((st) => ({
              value: st,
              label: WORK_ORDER_STATUS_LABELS_PT_BR[st],
            })),
          ]}
        />
      </div>

      {workOrdersQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-48 w-full rounded-xl bg-zinc-900" />
          <Skeleton className="h-48 w-full rounded-xl bg-zinc-900" />
        </div>
      ) : workOrders.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] py-12 px-6 text-center text-xs text-zinc-400">
          Nenhuma Ordem de Serviço encontrada. Aprove uma proposta comercial para
          gerar uma O.S. automaticamente.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {workOrders.map((wo) => {
            const checkedCount = wo.checklist_json.filter(
              (s) => s.is_checked
            ).length;
            const totalSteps = wo.checklist_json.length;
            const totalRequiredSerials = wo.required_serials_summary.reduce(
              (acc, r) => acc + r.required_quantity,
              0
            );
            const totalRegisteredSerials = wo.required_serials_summary.reduce(
              (acc, r) => acc + r.registered_quantity,
              0
            );
            const statusStyle = getStatusIndicator(wo.status);

            return (
              <div
                key={wo.id}
                className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 flex flex-col justify-between gap-4 hover:border-white/[0.14] transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-zinc-100 truncate">
                      {wo.customer.name}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5 truncate">
                      Técnico:{" "}
                      <span className="text-zinc-200 font-medium">
                        {wo.assigned_technician_name ?? "Equipe Técnica Bravo"}
                      </span>{" "}
                      · WhatsApp: {wo.customer.phone_whatsapp}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${statusStyle.textClass}`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${statusStyle.dotClass}`}
                    />
                    {WORK_ORDER_STATUS_LABELS_PT_BR[wo.status]}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-2.5 text-center">
                    <span className="text-[11px] text-zinc-500 block">
                      Checklist
                    </span>
                    <span className="text-xs font-medium text-zinc-100 tabular-nums mt-0.5 block">
                      {checkedCount} / {totalSteps}
                    </span>
                  </div>

                  <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-2.5 text-center">
                    <span className="text-[11px] text-zinc-500 block">
                      Fotos
                    </span>
                    <span className="text-xs font-medium text-zinc-100 tabular-nums mt-0.5 flex items-center justify-center gap-1">
                      <Camera className="size-3 text-zinc-400" />
                      {wo.installation_photos_keys.length}
                    </span>
                  </div>

                  <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-2.5 text-center">
                    <span className="text-[11px] text-zinc-500 block">
                      Números de Série
                    </span>
                    <span className="text-xs font-medium text-zinc-100 tabular-nums mt-0.5 flex items-center justify-center gap-1">
                      <QrCode className="size-3 text-zinc-400" />
                      {totalRegisteredSerials} / {totalRequiredSerials}
                    </span>
                  </div>
                </div>

                {wo.warranty_expires_at && (
                  <div className="rounded-lg border border-white/[0.06] bg-[#09090B] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                      <ShieldCheck className="size-3.5 shrink-0" />
                      Garantia ativa até{" "}
                      {formatDatePtBr(wo.warranty_expires_at)}
                    </span>
                    {wo.cloud_p2p_id && (
                      <code className="text-[11px] font-mono text-zinc-400">
                        {wo.cloud_p2p_id}
                      </code>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                  <Link href={`/quotes/${wo.quote_id}`}>
                    <Button
                      variant="ghost"
                      size="xs"
                      className="text-xs text-zinc-400 hover:text-zinc-100 hover:bg-transparent px-0"
                    >
                      Ver Proposta Origem
                    </Button>
                  </Link>

                  <Link href={`/work-orders/${wo.id}`}>
                    {wo.status === "COMPLETED" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 text-xs"
                      >
                        <CheckCircle2 className="size-3.5 text-emerald-400" />
                        Inspecionar O.S.
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="h-8 bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 text-xs"
                      >
                        <Wrench className="size-3.5" />
                        Abrir Execução
                      </Button>
                    )}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <LoadMoreFooter
        standalone
        hasNextPage={workOrdersQuery.hasNextPage}
        isFetchingNextPage={workOrdersQuery.isFetchingNextPage}
        onLoadMore={() => void workOrdersQuery.fetchNextPage()}
        loadedCount={workOrders.length}
        itemLabel="ordem(ns) de serviço"
      />
    </div>
  );
}
