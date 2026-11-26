"use client";

import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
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
import { workOrdersApi } from "@/lib/api-client";
import {
  CATEGORY_LABELS_PT_BR,
  QUOTE_STATUS_LABELS_PT_BR,
  formatCentsToBrl,
  formatDatePtBr,
  formatDateTimePtBr,
} from "@/lib/formatters";

export function Sha256VerifierPortal({
  sha256Hash,
}: {
  readonly sha256Hash: string;
}): React.JSX.Element {
  const verifyQuery = useQuery({
    queryKey: ["verify-sha256", sha256Hash],
    queryFn: () => workOrdersApi.verifyBySha256(sha256Hash),
    enabled: Boolean(sha256Hash),
  });

  if (verifyQuery.isLoading) {
    return (
      <div className="min-h-screen bg-[#09090B]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-4">
          <Skeleton className="h-14 w-full rounded-xl bg-zinc-900" />
          <Skeleton className="h-72 w-full rounded-xl bg-zinc-900" />
        </div>
      </div>
    );
  }

  if (verifyQuery.isError || !verifyQuery.data) {
    return (
      <div className="min-h-screen bg-[#09090B] flex items-center justify-center p-6">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-8 max-w-lg w-full space-y-4">
          <div className="flex items-center gap-2.5 text-red-400">
            <ShieldAlert className="size-5 shrink-0" />
            <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
              Certificado não encontrado
            </h1>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Nenhum certificado de proposta ou garantia corresponde ao digest
            SHA-256 informado.
          </p>
          <code className="block rounded-lg border border-white/[0.06] bg-[#09090B] p-3 font-mono text-xs text-zinc-300 break-all">
            {sha256Hash}
          </code>
          <Link href="/vault" className="block">
            <Button
              size="sm"
              className="w-full h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
            >
              Voltar ao Cofre de Garantias
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const doc = verifyQuery.data;

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Minimal Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#09090B]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-8 rounded-lg border border-white/[0.1] bg-[#111113] flex items-center justify-center shrink-0">
              <ShieldCheck className="size-4 text-zinc-100" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold tracking-tight text-zinc-100 truncate">
                Bravo ERP
              </span>
              <span className="text-xs text-zinc-600 hidden sm:inline">·</span>
              <span className="text-xs text-zinc-500 hidden sm:inline truncate">
                Verificação de Certificado
              </span>
            </div>
          </div>

          <Link
            href="/vault"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
          >
            <ArrowLeft className="size-3.5" />
            <span>Cofre de Garantias</span>
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
          {/* Header */}
          <div className="p-6 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100 flex items-center gap-2">
                <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
                <span>Documento Autêntico e Verificado</span>
              </h1>
              <p className="text-xs text-zinc-400">
                Emitido por {doc.organization_name} · CNPJ{" "}
                <span className="font-mono text-zinc-300">
                  {doc.organization_cnpj}
                </span>
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium shrink-0 ${
                doc.is_warranty_active ? "text-emerald-400" : "text-amber-400"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  doc.is_warranty_active ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {doc.is_warranty_active
                ? "Garantia ativa"
                : "Proposta autenticada"}
            </span>
          </div>

          {/* SHA-256 Digest & Metadata */}
          <div className="p-6 border-b border-white/[0.06] space-y-5">
            <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-4 space-y-1.5">
              <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
                Assinatura Digital SHA-256
              </span>
              <code className="text-xs font-mono break-all text-zinc-200 block">
                {doc.pdf_sha256_hash}
              </code>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-white/[0.06] bg-[#09090B] p-4 text-xs">
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500 block">Cliente</span>
                <div className="text-sm font-medium text-zinc-100">
                  {doc.customer_name}
                </div>
                <span className="block font-mono text-zinc-400">
                  {doc.customer_document_masked}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500 block">
                  Status e Valor
                </span>
                <div className="font-medium text-zinc-100">
                  {QUOTE_STATUS_LABELS_PT_BR[doc.quote_status]} (v
                  {doc.quote_version})
                </div>
                <span className="block font-medium text-zinc-100 tabular-nums">
                  {formatCentsToBrl(doc.total_sale_cents)}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500 block">
                  Garantia e Aceite
                </span>
                <div className="font-medium text-zinc-100 tabular-nums">
                  {doc.warranty_expires_at
                    ? `Garantia até ${formatDatePtBr(doc.warranty_expires_at)}`
                    : "Aguardando conclusão de campo"}
                </div>
                <span className="block text-zinc-400 tabular-nums">
                  IP: {doc.approved_by_ip ?? "—"} (
                  {formatDateTimePtBr(doc.approved_at)})
                </span>
              </div>
            </div>
          </div>

          {/* Registered Hardware Serial Numbers */}
          <div className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-100">
                Números de Série e Garantias ({doc.installed_serials.length})
              </h2>
              {doc.cloud_p2p_id && (
                <span className="font-mono text-xs text-zinc-400">
                  Cloud P2P: {doc.cloud_p2p_id}
                </span>
              )}
            </div>

            {doc.installed_serials.length === 0 ? (
              <p className="text-xs text-zinc-500 py-2">
                Nenhum número de série registrado até o momento para esta
                proposta.
              </p>
            ) : (
              <div className="rounded-lg border border-white/[0.06] overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-[#09090B] border-white/[0.06] hover:bg-[#09090B]">
                      <TableHead className="text-xs text-zinc-400">
                        Número de Série (S/N)
                      </TableHead>
                      <TableHead className="text-xs text-zinc-400">
                        Canal / Slot
                      </TableHead>
                      <TableHead className="text-xs text-zinc-400">
                        Equipamento (SKU)
                      </TableHead>
                      <TableHead className="text-xs text-zinc-400">
                        Categoria
                      </TableHead>
                      <TableHead className="text-xs text-zinc-400">
                        Garantia Cliente (12m)
                      </TableHead>
                      <TableHead className="text-xs text-zinc-400">
                        Garantia Fábrica
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-white/[0.06]">
                    {doc.installed_serials.map((sn) => (
                      <TableRow
                        key={sn.id}
                        className="border-white/[0.06] hover:bg-white/[0.02]"
                      >
                        <TableCell className="font-mono text-xs font-medium text-emerald-400">
                          {sn.serial_number}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-zinc-300">
                          {sn.channel_or_slot_label}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-zinc-100">
                          [{sn.sku}] {sn.name_pt_br}
                        </TableCell>
                        <TableCell className="text-xs text-zinc-400">
                          {CATEGORY_LABELS_PT_BR[sn.category]}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-zinc-100 tabular-nums">
                          {formatDatePtBr(sn.client_warranty_until)}
                        </TableCell>
                        <TableCell className="text-xs text-zinc-500 tabular-nums">
                          {formatDatePtBr(sn.distributor_warranty_until)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
