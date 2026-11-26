"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { quotesApi, workOrdersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { CATEGORY_LABELS_PT_BR, formatDatePtBr } from "@/lib/formatters";

export default function EquipmentWarrantyVaultPage(): React.JSX.Element {
  const router = useRouter();
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [serialSearch, setSerialSearch] = useState<string>("");
  const [sha256Input, setSha256Input] = useState<string>("");

  const workOrdersQuery = useQuery({
    queryKey: ["work-orders"],
    queryFn: () => workOrdersApi.list(),
    enabled: Boolean(user),
  });

  const quotesQuery = useQuery({
    queryKey: ["quotes"],
    queryFn: () => quotesApi.list(),
    enabled: Boolean(user),
  });

  const expiringQuery = useQuery({
    queryKey: ["warranties-expiring"],
    queryFn: () => workOrdersApi.listExpiringWarranties(),
    enabled: Boolean(user && isOwner),
  });

  const workOrders = workOrdersQuery.data ?? [];
  const quotesWithHash = (quotesQuery.data ?? []).filter((q) =>
    Boolean(q.pdf_sha256_hash)
  );
  const expiringWarranties = expiringQuery.data ?? [];

  const flattenedSerials = workOrders.flatMap((wo) =>
    wo.installed_serials.map((sn) => ({
      ...sn,
      customerName: wo.customer.name,
      customerPhone: wo.customer.phone_whatsapp,
      workOrderStatus: wo.status,
      cloudP2pId: wo.cloud_p2p_id,
    }))
  );

  const filteredSerials = flattenedSerials.filter((sn) => {
    const term = serialSearch.trim().toLowerCase();
    if (!term) return true;
    return (
      sn.serial_number.toLowerCase().includes(term) ||
      sn.sku.toLowerCase().includes(term) ||
      sn.name_pt_br.toLowerCase().includes(term) ||
      sn.customerName.toLowerCase().includes(term) ||
      sn.channel_or_slot_label.toLowerCase().includes(term)
    );
  });

  const handleVerifyHashSubmit = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned = sha256Input.trim();
    if (!cleaned) return;
    router.push(`/verify/${cleaned}`);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
          Garantias
        </h1>
        <p className="text-sm text-zinc-400">
          Rastreabilidade de números de série, vigência de garantia e
          verificação de certificados.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-1.5">
          <span className="block text-xs font-medium text-zinc-400">
            Equipamentos rastreados
          </span>
          <div className="text-2xl font-semibold text-zinc-50 tabular-nums">
            {flattenedSerials.length}
          </div>
          <p className="text-xs text-zinc-500">Números de série registrados</p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-1.5">
          <span className="block text-xs font-medium text-zinc-400">
            Certificados emitidos
          </span>
          <div className="text-2xl font-semibold text-zinc-50 tabular-nums">
            {quotesWithHash.length}
          </div>
          <p className="text-xs text-zinc-500">
            Documentos com assinatura digital
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-1.5">
          <span className="block text-xs font-medium text-zinc-400">
            Vencimento próximo
          </span>
          <div className="text-2xl font-semibold text-zinc-50 tabular-nums">
            {isOwner ? expiringWarranties.length : "—"}
          </div>
          <p className="text-xs text-zinc-500">
            {isOwner
              ? "Instalações próximas de 12 meses"
              : "Visível ao proprietário"}
          </p>
        </div>
      </div>

      {/* Certificate Verifier */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-zinc-100">
            Verificar certificado de garantia
          </h2>
          <p className="text-xs text-zinc-400">
            Informe o código SHA-256 do documento ou selecione um certificado
            emitido abaixo.
          </p>
        </div>

        <form
          onSubmit={handleVerifyHashSubmit}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <Input
            value={sha256Input}
            onChange={(e) => setSha256Input(e.target.value)}
            placeholder="Cole o código SHA-256 (64 caracteres)..."
            className="h-9 bg-[#09090B] border-white/[0.1] font-mono text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0 flex-1"
          />
          <Button
            type="submit"
            disabled={!sha256Input.trim()}
            className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium shrink-0"
          >
            Verificar autenticidade
          </Button>
        </form>

        {quotesWithHash.length > 0 && (
          <div className="pt-2 border-t border-white/[0.06] flex flex-wrap gap-2">
            {quotesWithHash.map((q) => (
              <Link
                key={q.id}
                href={`/verify/${q.pdf_sha256_hash ?? ""}`}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#09090B] px-3 py-1.5 text-xs text-zinc-300 hover:border-white/[0.18] hover:text-white transition-colors"
              >
                <span>{q.customer.name}</span>
                <span className="font-mono text-[11px] text-zinc-500">
                  {q.pdf_sha256_hash?.slice(0, 10)}…
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Expiring Warranties */}
      {isOwner && expiringWarranties.length > 0 && (
        <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.06]">
            <h2 className="text-sm font-semibold text-zinc-100">
              Garantias próximas do vencimento ({expiringWarranties.length})
            </h2>
          </div>
          <div className="divide-y divide-white/[0.06]">
            {expiringWarranties.map((item) => (
              <div
                key={item.work_order_id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.02] transition-colors"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-sm font-medium text-zinc-100">
                      {item.customer_name}
                    </span>
                    <span className="text-xs font-medium text-amber-400 tabular-nums">
                      Vence em {item.days_until_expiration} dia(s)
                    </span>
                  </div>
                  <p className="text-xs text-zinc-500 tabular-nums">
                    Vencimento: {formatDatePtBr(item.warranty_expires_at)} ·{" "}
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

      {/* Serial Number Table */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-sm font-semibold text-zinc-100">
              Números de série registrados ({filteredSerials.length})
            </h2>
            <p className="text-xs text-zinc-500">
              Consulte por número de série, código do produto, cliente ou canal.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="size-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={serialSearch}
              onChange={(e) => setSerialSearch(e.target.value)}
              placeholder="Buscar S/N, código ou cliente..."
              className="h-9 pl-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
            />
          </div>
        </div>

        {workOrdersQuery.isLoading ? (
          <div className="p-5">
            <Skeleton className="h-56 w-full bg-zinc-800" />
          </div>
        ) : filteredSerials.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            Nenhum número de série encontrado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-white/[0.06] hover:bg-transparent">
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 px-5">
                    Número de série
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Canal / Slot
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Equipamento
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Categoria
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Cliente
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Garantia cliente
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Garantia fábrica
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right pr-5">
                    O.S.
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredSerials.map((sn) => (
                  <TableRow
                    key={sn.id}
                    className="border-b border-white/[0.05] hover:bg-white/[0.02]"
                  >
                    <TableCell className="font-mono text-xs font-medium text-zinc-100 px-5">
                      {sn.serial_number}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-zinc-400">
                      {sn.channel_or_slot_label}
                    </TableCell>
                    <TableCell className="text-xs text-zinc-200">
                      <span className="font-mono text-zinc-400 mr-1.5">
                        {sn.sku}
                      </span>
                      {sn.name_pt_br}
                    </TableCell>
                    <TableCell className="text-xs text-zinc-400">
                      {CATEGORY_LABELS_PT_BR[sn.category]}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium text-zinc-100">
                        {sn.customerName}
                      </div>
                      {sn.cloudP2pId && (
                        <span className="text-[11px] font-mono text-zinc-500">
                          P2P: {sn.cloudP2pId}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-zinc-200 tabular-nums">
                      {formatDatePtBr(sn.client_warranty_until)}
                    </TableCell>
                    <TableCell className="text-xs text-zinc-500 tabular-nums">
                      {formatDatePtBr(sn.distributor_warranty_until)}
                    </TableCell>
                    <TableCell className="text-right pr-5">
                      <Link
                        href={`/work-orders/${sn.work_order_id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
                      >
                        <span>Abrir</span>
                        <ArrowRight className="size-3" />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
