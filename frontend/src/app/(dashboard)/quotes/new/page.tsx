"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  SizingCalculatorWorkspace,
  type SizingDraftSnapshot,
} from "@/components/sizing/sizing-calculator-workspace";
import {
  SIZING_DRAFT_STORAGE_KEY,
  catalogApi,
  quotesApi,
  toastProblemError,
} from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { CATEGORY_LABELS_PT_BR, formatCentsToBrl } from "@/lib/formatters";
import {
  formatBrPhone,
  formatCpfCnpj,
  isValidBrPhone,
  isValidCpfOrCnpj,
} from "@/lib/input-masks";
import { isCatalogOwnerItem } from "@/types/api";

interface EditableQuoteLine {
  readonly catalog_item_id: string;
  readonly sku: string;
  readonly name_pt_br: string;
  readonly quantity: number;
  readonly unit_sale_cents: number;
  readonly unit_cost_cents?: number;
  readonly is_auto_derived: boolean;
}

const newCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe a razão social ou nome.")
    .max(160, "Máximo de 160 caracteres."),
  document_cpf_cnpj: z
    .string()
    .refine(isValidCpfOrCnpj, "Informe um CPF ou CNPJ válido."),
  phone_whatsapp: z
    .string()
    .refine(isValidBrPhone, "Informe um WhatsApp válido com DDD."),
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .max(254, "E-mail muito longo."),
});

type NewCustomerFormValues = z.infer<typeof newCustomerSchema>;

function loadStoredSizingDraft(): {
  readonly lines: EditableQuoteLine[];
  readonly snapshot: Readonly<Record<string, unknown>> | null;
} {
  if (typeof window === "undefined") {
    return { lines: [], snapshot: null };
  }
  try {
    const raw = window.localStorage.getItem(SIZING_DRAFT_STORAGE_KEY);
    if (!raw) {
      return { lines: [], snapshot: null };
    }
    const parsed = JSON.parse(raw) as SizingDraftSnapshot;
    if (parsed?.calculation?.bom_items) {
      return {
        lines: parsed.calculation.bom_items.map((item) => ({
          catalog_item_id: item.catalog_item_id,
          sku: item.sku,
          name_pt_br: item.name_pt_br,
          quantity: item.quantity,
          unit_sale_cents: item.unit_sale_cents,
          unit_cost_cents:
            "unit_cost_cents" in item ? item.unit_cost_cents : undefined,
          is_auto_derived: item.is_auto_derived,
        })),
        snapshot: {
          camera_groups: parsed.camera_groups,
          topology: parsed.calculation.topology,
          storage: parsed.calculation.storage,
          electrical: parsed.calculation.electrical,
        },
      };
    }
  } catch {
    // Ignore corrupt draft
  }
  return { lines: [], snapshot: null };
}

const INPUT_CLASS =
  "h-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export default function NewQuotePage(): React.JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [validDays, setValidDays] = useState<number>(15);
  const [showNewCustomerForm, setShowNewCustomerForm] =
    useState<boolean>(false);
  const [lines, setLines] = useState<EditableQuoteLine[]>(
    () => loadStoredSizingDraft().lines
  );
  const [sizingSnapshotJson] = useState<
    Readonly<Record<string, unknown>> | null
  >(() => loadStoredSizingDraft().snapshot);
  const [selectedCatalogItemId, setSelectedCatalogItemId] =
    useState<string>("");
  const [addQuantity, setAddQuantity] = useState<number>(1);

  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: () => quotesApi.listCustomers(),
    enabled: Boolean(user),
  });

  const catalogQuery = useQuery({
    queryKey: ["catalog"],
    queryFn: () => catalogApi.list(),
    enabled: Boolean(user),
  });

  const activeCustomerId =
    selectedCustomerId || customersQuery.data?.[0]?.id || "";
  const activeCatalogItemId =
    selectedCatalogItemId || catalogQuery.data?.[0]?.id || "";

  const customerForm = useForm<NewCustomerFormValues>({
    resolver: zodResolver(newCustomerSchema),
    defaultValues: {
      name: "",
      document_cpf_cnpj: "",
      phone_whatsapp: "",
      email: "",
    },
  });

  const createCustomerMutation = useMutation({
    mutationFn: (values: NewCustomerFormValues) =>
      quotesApi.createCustomer({
        ...values,
        address_json: { city: "São Paulo", state: "SP" },
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      setSelectedCustomerId(created.id);
      setShowNewCustomerForm(false);
      customerForm.reset();
      toast.success(`Cliente "${created.name}" cadastrado.`);
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao cadastrar cliente");
    },
  });

  const createQuoteMutation = useMutation({
    mutationFn: () =>
      quotesApi.create({
        customer_id: activeCustomerId,
        valid_days: validDays,
        sizing_input_json: sizingSnapshotJson,
        items: lines.map((line) => ({
          catalog_item_id: line.catalog_item_id,
          quantity: line.quantity,
          unit_sale_cents: line.unit_sale_cents,
          is_auto_derived: line.is_auto_derived,
        })),
      }),
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      toast.success("Proposta criada em rascunho.", {
        description: `Total: ${formatCentsToBrl(created.total_sale_cents)}`,
      });
      router.push(`/quotes/${created.id}`);
    },
    onError: (err) => {
      toastProblemError(err, "Falha ao salvar proposta");
    },
  });

  const handleAddManualItem = (): void => {
    const item = (catalogQuery.data ?? []).find(
      (c) => c.id === activeCatalogItemId
    );
    if (!item) return;

    setLines((prev) => {
      const existingIdx = prev.findIndex(
        (l) => l.catalog_item_id === item.id
      );
      if (existingIdx >= 0) {
        return prev.map((l, idx) =>
          idx === existingIdx
            ? { ...l, quantity: l.quantity + Math.max(1, addQuantity) }
            : l
        );
      }
      return [
        ...prev,
        {
          catalog_item_id: item.id,
          sku: item.sku,
          name_pt_br: item.name_pt_br,
          quantity: Math.max(1, addQuantity),
          unit_sale_cents: item.sale_price_cents,
          unit_cost_cents: isCatalogOwnerItem(item)
            ? item.cost_price_cents
            : undefined,
          is_auto_derived: false,
        },
      ];
    });
  };

  const totalSaleCents = lines.reduce(
    (acc, l) => acc + l.quantity * l.unit_sale_cents,
    0
  );
  const totalCostCents = lines.reduce(
    (acc, l) => acc + l.quantity * (l.unit_cost_cents ?? 0),
    0
  );
  const marginPercent =
    totalSaleCents > 0
      ? ((totalSaleCents - totalCostCents) / totalSaleCents) * 100
      : 0;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <Link
          href="/quotes"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="size-3.5" />
          <span>Propostas</span>
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
          Nova proposta
        </h1>
      </div>

      <Tabs defaultValue="wizard" className="space-y-6">
        <TabsList className="bg-[#111113] border border-white/[0.08] p-1">
          <TabsTrigger
            value="wizard"
            className="text-xs text-zinc-400 hover:text-zinc-100 data-active:bg-zinc-800 data-active:text-zinc-50 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-50"
          >
            1. Dimensionamento assistido
          </TabsTrigger>
          <TabsTrigger
            value="manual"
            className="text-xs text-zinc-400 hover:text-zinc-100 data-active:bg-zinc-800 data-active:text-zinc-50 data-[state=active]:bg-zinc-800 data-[state=active]:text-zinc-50"
          >
            2. Cliente e itens ({lines.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="wizard">
          <SizingCalculatorWorkspace mode="quote-builder" />
        </TabsContent>

        <TabsContent value="manual" className="space-y-6">
          {/* Customer & Terms */}
          <section className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold text-zinc-100">
                  Cliente e validade
                </h2>
                <p className="text-xs text-zinc-500">
                  Selecione um cliente existente ou cadastre um novo.
                </p>
              </div>
              {isOwner && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => setShowNewCustomerForm((v) => !v)}
                  className="h-8 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs"
                >
                  {showNewCustomerForm ? "Cancelar" : "Novo cliente"}
                </Button>
              )}
            </div>

            {showNewCustomerForm && (
              <form
                noValidate
                onSubmit={(e) =>
                  void customerForm.handleSubmit((vals) =>
                    createCustomerMutation.mutate(vals)
                  )(e)
                }
                className="rounded-xl bg-[#09090B] border border-white/[0.08] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-start"
              >
                <div className="space-y-1.5">
                  <Label className="text-xs text-zinc-300">
                    Razão social / Nome
                  </Label>
                  <Input
                    maxLength={160}
                    className={INPUT_CLASS}
                    placeholder="Condomínio Solar..."
                    {...customerForm.register("name")}
                  />
                  {customerForm.formState.errors.name && (
                    <p className="text-[11px] text-red-400">
                      {customerForm.formState.errors.name.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-zinc-300">CNPJ / CPF</Label>
                  <Input
                    inputMode="numeric"
                    maxLength={18}
                    className={INPUT_CLASS}
                    placeholder="000.000.000-00 ou 00.000.000/0001-00"
                    {...customerForm.register("document_cpf_cnpj")}
                    onChange={(e) => {
                      const formatted = formatCpfCnpj(e.target.value);
                      customerForm.setValue("document_cpf_cnpj", formatted, {
                        shouldValidate: customerForm.formState.isSubmitted,
                      });
                    }}
                  />
                  {customerForm.formState.errors.document_cpf_cnpj && (
                    <p className="text-[11px] text-red-400">
                      {customerForm.formState.errors.document_cpf_cnpj.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-zinc-300">WhatsApp</Label>
                  <Input
                    inputMode="tel"
                    maxLength={15}
                    className={INPUT_CLASS}
                    placeholder="(11) 99999-0000"
                    {...customerForm.register("phone_whatsapp")}
                    onChange={(e) => {
                      const formatted = formatBrPhone(e.target.value);
                      customerForm.setValue("phone_whatsapp", formatted, {
                        shouldValidate: customerForm.formState.isSubmitted,
                      });
                    }}
                  />
                  {customerForm.formState.errors.phone_whatsapp && (
                    <p className="text-[11px] text-red-400">
                      {customerForm.formState.errors.phone_whatsapp.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-zinc-300">E-mail</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      type="email"
                      maxLength={254}
                      className={INPUT_CLASS}
                      placeholder="contato@empresa.com.br"
                      {...customerForm.register("email")}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={createCustomerMutation.isPending}
                      className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium shrink-0"
                    >
                      Salvar
                    </Button>
                  </div>
                  {customerForm.formState.errors.email && (
                    <p className="text-[11px] text-red-400">
                      {customerForm.formState.errors.email.message}
                    </p>
                  )}
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <Label className="text-xs text-zinc-300">Cliente</Label>
                <SimpleSelect
                  value={activeCustomerId}
                  onValueChange={setSelectedCustomerId}
                  className="h-9 bg-[#09090B]"
                  options={(customersQuery.data ?? []).map((c) => ({
                    value: c.id,
                    label: `${c.name} — ${c.document_cpf_cnpj} (${c.phone_whatsapp})`,
                  }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-zinc-300">Validade (dias)</Label>
                <Input
                  type="number"
                  min={1}
                  max={180}
                  value={validDays}
                  onChange={(e) =>
                    setValidDays(Math.max(1, Number(e.target.value) || 15))
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* Items Builder */}
          <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
            <div className="p-5 border-b border-white/[0.06] space-y-4">
              <h2 className="text-sm font-semibold text-zinc-100">
                Itens da proposta
              </h2>

              <div className="flex flex-wrap items-end gap-3 rounded-xl bg-[#09090B] p-3.5 border border-white/[0.08]">
                <div className="flex-1 min-w-[240px] space-y-1.5">
                  <Label className="text-xs text-zinc-300">
                    Adicionar do catálogo
                  </Label>
                  <SimpleSelect
                    value={activeCatalogItemId}
                    onValueChange={setSelectedCatalogItemId}
                    className="h-9 bg-[#111113]"
                    options={(catalogQuery.data ?? []).map((item) => ({
                      value: item.id,
                      label: `[${item.sku}] ${item.name_pt_br} — ${formatCentsToBrl(item.sale_price_cents)} (Disp: ${item.available_quantity} un.) — ${CATEGORY_LABELS_PT_BR[item.category]}`,
                    }))}
                  />
                </div>

                <div className="w-24 space-y-1.5">
                  <Label className="text-xs text-zinc-300">Qtd.</Label>
                  <Input
                    type="number"
                    min={1}
                    value={addQuantity}
                    onChange={(e) =>
                      setAddQuantity(Math.max(1, Number(e.target.value) || 1))
                    }
                    className={INPUT_CLASS}
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleAddManualItem}
                  variant="outline"
                  className="h-9 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs gap-1.5"
                >
                  <Plus className="size-3.5" />
                  Incluir
                </Button>
              </div>
            </div>

            {lines.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-500">
                Nenhum item adicionado. Use o dimensionamento assistido ou
                inclua equipamentos acima.
              </div>
            ) : (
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
                        Origem
                      </TableHead>
                      <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                        Qtd.
                      </TableHead>
                      <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                        Venda unit.
                      </TableHead>
                      <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                        Subtotal
                      </TableHead>
                      <TableHead className="w-14 pr-5" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((line, idx) => (
                      <TableRow
                        key={line.catalog_item_id}
                        className="border-b border-white/[0.05] hover:bg-white/[0.02]"
                      >
                        <TableCell className="font-mono text-xs text-zinc-300 px-5">
                          {line.sku}
                        </TableCell>
                        <TableCell className="text-xs font-medium text-zinc-100">
                          {line.name_pt_br}
                        </TableCell>
                        <TableCell className="text-xs text-zinc-400">
                          {line.is_auto_derived
                            ? "Dimensionamento"
                            : "Manual"}
                        </TableCell>
                        <TableCell className="text-right">
                          <Input
                            type="number"
                            min={1}
                            value={line.quantity}
                            onChange={(e) => {
                              const q = Math.max(
                                1,
                                Number(e.target.value) || 1
                              );
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, quantity: q } : l
                                )
                              );
                            }}
                            className="h-7 w-20 ml-auto text-right bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 tabular-nums"
                          />
                        </TableCell>
                        <TableCell className="text-right text-xs text-zinc-300 tabular-nums">
                          {formatCentsToBrl(line.unit_sale_cents)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium text-zinc-100 tabular-nums">
                          {formatCentsToBrl(
                            line.quantity * line.unit_sale_cents
                          )}
                        </TableCell>
                        <TableCell className="text-right pr-5">
                          <button
                            type="button"
                            onClick={() =>
                              setLines((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="text-zinc-500 hover:text-red-400 transition-colors p-1"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            <div className="px-5 py-4 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-400 tabular-nums">
                <span>
                  Total{" "}
                  <strong className="text-base text-zinc-50 font-semibold ml-1">
                    {formatCentsToBrl(totalSaleCents)}
                  </strong>
                </span>
                {isOwner && totalCostCents > 0 && (
                  <>
                    <span>
                      Custo{" "}
                      <strong className="text-zinc-200 font-medium">
                        {formatCentsToBrl(totalCostCents)}
                      </strong>
                    </span>
                    <span>
                      Margem{" "}
                      <strong className="text-emerald-400 font-medium">
                        {marginPercent.toFixed(1)}%
                      </strong>
                    </span>
                  </>
                )}
              </div>

              <Button
                type="button"
                disabled={
                  !isOwner ||
                  lines.length === 0 ||
                  !activeCustomerId ||
                  createQuoteMutation.isPending
                }
                onClick={() => createQuoteMutation.mutate()}
                className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium"
              >
                {createQuoteMutation.isPending
                  ? "Salvando..."
                  : "Salvar rascunho"}
              </Button>
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
