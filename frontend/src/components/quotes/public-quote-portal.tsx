"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertOctagon,
  CheckCircle2,
  ClipboardList,
  FileDown,
  Lock,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ApiProblemError,
  quotesApi,
  toastProblemError,
} from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatProblemForUser } from "@/lib/error-messages";
import {
  CATEGORY_LABELS_PT_BR,
  QUOTE_STATUS_LABELS_PT_BR,
  formatCentsToBrl,
  formatDatePtBr,
  formatDateTimePtBr,
} from "@/lib/formatters";
import type { ProblemDetails, QuoteStatus } from "@/types/api";

function getQuoteStatusStyle(status: QuoteStatus): {
  readonly dotClass: string;
  readonly textClass: string;
} {
  if (status === "APPROVED") {
    return { dotClass: "bg-emerald-400", textClass: "text-emerald-400" };
  }
  if (status === "SENT") {
    return { dotClass: "bg-sky-400", textClass: "text-sky-400" };
  }
  if (status === "CANCELED" || status === "EXPIRED") {
    return { dotClass: "bg-red-400", textClass: "text-red-400" };
  }
  return { dotClass: "bg-amber-400", textClass: "text-amber-400" };
}

export function PublicQuotePortal({
  publicToken,
}: {
  readonly publicToken: string;
}): React.JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { demoModeEnabled, loginWithDemoPersona, isSwitchingDemo } = useAuth();
  const [clientNotes, setClientNotes] = useState<string>("");
  const [lastProblem, setLastProblem] = useState<ProblemDetails | null>(null);

  const quoteQuery = useQuery({
    queryKey: ["public-quote", publicToken],
    queryFn: () => quotesApi.getPublicQuote(publicToken),
    enabled: Boolean(publicToken),
  });

  const approveMutation = useMutation({
    mutationFn: () =>
      quotesApi.approvePublicQuote(publicToken, {
        accepted_terms: true,
        client_notes: clientNotes.trim() || null,
      }),
    onSuccess: async (updated) => {
      setLastProblem(null);
      await queryClient.invalidateQueries({
        queryKey: ["public-quote", publicToken],
      });
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
      toast.success("Proposta Comercial Aprovada com Sucesso!", {
        description: `Estoque reservado e Ordem de Serviço gerada (${updated.work_order_id ?? ""}).`,
      });
    },
    onError: (err) => {
      if (err instanceof ApiProblemError) {
        setLastProblem(err.problem);
      }
      toastProblemError(err, "Não foi possível aprovar a proposta");
    },
  });

  if (quoteQuery.isLoading) {
    return (
      <div className="min-h-screen bg-[#09090B]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-4">
          <Skeleton className="h-14 w-full rounded-xl bg-zinc-900" />
          <Skeleton className="h-96 w-full rounded-xl bg-zinc-900" />
        </div>
      </div>
    );
  }

  if (quoteQuery.isError || !quoteQuery.data) {
    return (
      <div className="min-h-screen bg-[#09090B] flex items-center justify-center p-6">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-8 max-w-md w-full text-center space-y-4">
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            Proposta não encontrada
          </h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Verifique se o link da proposta está correto ou solicite um novo
            envio ao responsável comercial.
          </p>
          <Link href="/login" className="inline-block">
            <Button
              size="sm"
              className="h-9 px-4 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
            >
              Voltar ao Login
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const quote = quoteQuery.data;
  const statusStyle = getQuoteStatusStyle(quote.status);
  const friendlyProblem = lastProblem
    ? formatProblemForUser(lastProblem, "Não foi possível aprovar a proposta")
    : null;

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100">
      {/* Minimal Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#09090B]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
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
                Proposta Comercial
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {demoModeEnabled && quote.work_order_id && (
              <Button
                size="xs"
                variant="outline"
                disabled={isSwitchingDemo}
                onClick={async () => {
                  await loginWithDemoPersona("TECHNICIAN", { redirect: false });
                  router.push(`/work-orders/${quote.work_order_id}`);
                }}
                className="border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 h-8 text-xs"
              >
                <Wrench className="size-3.5" />
                Executar O.S.
              </Button>
            )}
            <Link
              href="/dashboard"
              className="text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              Acessar painel
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 pb-16">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
          {/* Header Section */}
          <div className="p-6 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
                Bravo Segurança Eletrônica Ltda
              </h1>
              <p className="text-xs text-zinc-400 mt-0.5">
                Proposta Técnica e Comercial ·{" "}
                <span className="font-mono text-zinc-300">
                  #{quote.public_token.slice(0, 8)}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium mr-1 ${statusStyle.textClass}`}
              >
                <span
                  className={`size-1.5 rounded-full ${statusStyle.dotClass}`}
                />
                {QUOTE_STATUS_LABELS_PT_BR[quote.status]}
              </span>

              {quote.pdf_download_url && (
                <a
                  href={quote.pdf_download_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 text-xs"
                  >
                    <FileDown className="size-3.5" />
                    Baixar PDF
                  </Button>
                </a>
              )}

              {quote.pdf_sha256_hash && (
                <Link href={`/verify/${quote.pdf_sha256_hash}`}>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 text-xs"
                  >
                    <ShieldCheck className="size-3.5" />
                    Verificar Autenticidade
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Customer & Validity Grid */}
          <div className="p-6 border-b border-white/[0.06] space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-lg border border-white/[0.06] bg-[#09090B] p-4 text-xs">
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500 block">Cliente</span>
                <div className="text-sm font-medium text-zinc-100">
                  {quote.customer.name}
                </div>
                <span className="block font-mono text-zinc-400">
                  {quote.customer.document_cpf_cnpj}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500 block">Contato</span>
                <div className="font-medium text-zinc-100">
                  {quote.customer.phone_whatsapp}
                </div>
                <span className="block text-zinc-400">
                  {quote.customer.email}
                </span>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] text-zinc-500 block">
                  Validade
                </span>
                <div className="font-medium text-zinc-100 tabular-nums">
                  Até {formatDatePtBr(quote.valid_until)}
                </div>
                {quote.approved_at && (
                  <span className="block text-emerald-400 font-medium tabular-nums">
                    Aprovada em {formatDateTimePtBr(quote.approved_at)}
                  </span>
                )}
              </div>
            </div>

            {/* Problem Details Alert if Stock Conflict Occurred */}
            {friendlyProblem && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/[0.06] p-4 text-xs space-y-2">
                <div className="flex items-center gap-1.5 font-medium text-red-400">
                  <AlertOctagon className="size-4 shrink-0" />
                  <span>{friendlyProblem.title}</span>
                </div>
                <p className="text-zinc-300">{friendlyProblem.description}</p>
                {friendlyProblem.items.length > 0 && (
                  <ul className="list-disc pl-5 space-y-0.5 text-zinc-300">
                    {friendlyProblem.items.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Scope Table */}
          <div className="p-6 border-b border-white/[0.06] space-y-3">
            <h2 className="text-sm font-semibold text-zinc-100">
              Escopo de Equipamentos, Acessórios e Serviços
            </h2>

            <div className="rounded-lg border border-white/[0.06] overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#09090B] border-white/[0.06] hover:bg-[#09090B]">
                    <TableHead className="text-xs text-zinc-400">SKU</TableHead>
                    <TableHead className="text-xs text-zinc-400">
                      Descrição
                    </TableHead>
                    <TableHead className="text-xs text-zinc-400">
                      Categoria
                    </TableHead>
                    <TableHead className="text-right text-xs text-zinc-400">
                      Qtd.
                    </TableHead>
                    <TableHead className="text-right text-xs text-zinc-400">
                      Valor Unit.
                    </TableHead>
                    <TableHead className="text-right text-xs text-zinc-400">
                      Subtotal
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-white/[0.06]">
                  {quote.items.map((item) => (
                    <TableRow
                      key={item.id}
                      className="border-white/[0.06] hover:bg-white/[0.02]"
                    >
                      <TableCell className="font-mono text-xs font-medium text-zinc-200">
                        {item.sku}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-zinc-100">
                        {item.name_pt_br}
                      </TableCell>
                      <TableCell className="text-xs text-zinc-400">
                        {CATEGORY_LABELS_PT_BR[item.category]}
                      </TableCell>
                      <TableCell className="text-right font-medium text-xs text-zinc-100 tabular-nums">
                        {item.quantity}
                      </TableCell>
                      <TableCell className="text-right text-xs text-zinc-300 tabular-nums">
                        {formatCentsToBrl(item.unit_sale_cents)}
                      </TableCell>
                      <TableCell className="text-right font-medium text-xs text-zinc-100 tabular-nums">
                        {formatCentsToBrl(item.line_total_sale_cents)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Investment Total & Approval Footer */}
          <div className="p-6 bg-[#09090B]/50 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-1.5">
              <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
                Investimento Total
              </span>
              <div className="text-3xl font-semibold tracking-tight text-zinc-100 tabular-nums">
                {formatCentsToBrl(quote.total_sale_cents)}
              </div>
              <p className="text-xs text-zinc-400 flex items-center gap-1.5 pt-1">
                <Lock className="size-3.5 text-zinc-500 shrink-0" />
                Garantia integral de 12 meses para instalação + garantia de
                fábrica dos equipamentos.
              </p>
            </div>

            {quote.status === "SENT" ? (
              <div className="flex flex-col sm:flex-row sm:items-end gap-3 w-full md:w-auto">
                <div className="space-y-1.5 flex-1 sm:w-64">
                  <Label className="text-xs text-zinc-400">
                    Observações para a equipe técnica (opcional)
                  </Label>
                  <Input
                    value={clientNotes}
                    onChange={(e) => setClientNotes(e.target.value)}
                    placeholder="Ex.: Liberar portaria a partir das 08h"
                    className="h-9 bg-[#09090B] border-white/[0.1] text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0 text-xs"
                  />
                </div>
                <Button
                  type="button"
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate()}
                  className="h-9 px-5 bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 text-xs shrink-0"
                >
                  <CheckCircle2 className="size-3.5" />
                  {approveMutation.isPending
                    ? "Aprovando..."
                    : "Aprovar Proposta"}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col sm:items-end gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusStyle.textClass}`}
                >
                  <span
                    className={`size-1.5 rounded-full ${statusStyle.dotClass}`}
                  />
                  Status: {QUOTE_STATUS_LABELS_PT_BR[quote.status]}
                </span>
                {quote.work_order_id && (
                  <Link href={`/work-orders/${quote.work_order_id}`}>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 text-xs"
                    >
                      <ClipboardList className="size-3.5" />
                      Acompanhar Ordem de Serviço
                    </Button>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
