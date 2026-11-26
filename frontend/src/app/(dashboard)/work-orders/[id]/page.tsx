"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Play,
  QrCode,
  ScanBarcode,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { toastProblemError, workOrdersApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  CATEGORY_LABELS_PT_BR,
  WORK_ORDER_STATUS_LABELS_PT_BR,
  formatDatePtBr,
  formatDateTimePtBr,
} from "@/lib/formatters";
import type { RequiredSerialItemSummary } from "@/types/api";

function generateRealisticSerial(sku: string, index: number): string {
  const randomSuffix = Math.random().toString(36).substring(2, 7).toUpperCase();
  if (sku.startsWith("WD")) {
    return `WDP-WX${index}2A9${randomSuffix}`;
  }
  return `ITB-${sku.replace(/[^A-Z0-9]/gi, "")}-${randomSuffix}`;
}

function suggestChannelLabel(
  reqItem: RequiredSerialItemSummary,
  nextIndex: number
): string {
  const num = String(nextIndex).padStart(2, "0");
  if (reqItem.category === "DVR") {
    return `RACK-DVR-${num}`;
  }
  if (reqItem.category === "HDD") {
    return `SATA-${num}`;
  }
  if (reqItem.category === "CAMERA_IP") {
    return `IP-CH-${num} (Portaria / Acesso)`;
  }
  if (reqItem.category === "POE_SWITCH") {
    return `RACK-SW-POE-${num}`;
  }
  return `BNC-${num} (Perímetro)`;
}

export default function WorkOrderExecutionPage(): React.JSX.Element {
  const params = useParams<{ id: string }>();
  const workOrderId = params.id;
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [cloudP2pIdDraft, setCloudP2pIdDraft] = useState<string | null>(null);
  const [fieldNotesDraft, setFieldNotesDraft] = useState<string | null>(null);
  const [selectedCatalogItemId, setSelectedCatalogItemId] =
    useState<string>("");
  const [serialNumberInput, setSerialNumberInput] = useState<string>("");
  const [channelLabelDraft, setChannelLabelDraft] = useState<string | null>(
    null
  );

  const woQuery = useQuery({
    queryKey: ["work-order", workOrderId],
    queryFn: () => workOrdersApi.getById(workOrderId),
    enabled: Boolean(user && workOrderId),
  });

  const woData = woQuery.data;
  const cloudP2pId = cloudP2pIdDraft ?? woData?.cloud_p2p_id ?? "";
  const fieldNotes = fieldNotesDraft ?? woData?.notes ?? "";

  const defaultTargetSummary =
    woData?.required_serials_summary.find((r) => !r.is_satisfied) ??
    woData?.required_serials_summary[0];
  const activeCatalogItemId =
    selectedCatalogItemId || defaultTargetSummary?.catalog_item_id || "";
  const activeSummary =
    woData?.required_serials_summary.find(
      (r) => r.catalog_item_id === activeCatalogItemId
    ) ?? defaultTargetSummary;
  const channelLabelInput =
    channelLabelDraft ??
    (activeSummary
      ? suggestChannelLabel(activeSummary, activeSummary.registered_quantity + 1)
      : "");

  const invalidateWo = async (): Promise<void> => {
    await queryClient.invalidateQueries({
      queryKey: ["work-order", workOrderId],
    });
    await queryClient.invalidateQueries({ queryKey: ["work-orders"] });
    await queryClient.invalidateQueries({ queryKey: ["quotes"] });
  };

  const startMutation = useMutation({
    mutationFn: () => workOrdersApi.start(workOrderId, fieldNotes || undefined),
    onSuccess: async () => {
      await invalidateWo();
      toast.success("Ordem de Serviço iniciada em campo!");
    },
    onError: (err) => toastProblemError(err, "Erro ao iniciar O.S."),
  });

  const checklistMutation = useMutation({
    mutationFn: (payload: {
      readonly step_id?: string;
      readonly is_checked?: boolean;
      readonly steps?: readonly {
        readonly step_id: string;
        readonly is_checked: boolean;
      }[];
      readonly cloud_p2p_id?: string | null;
      readonly notes?: string | null;
    }) => workOrdersApi.updateChecklist(workOrderId, payload),
    onSuccess: async () => {
      await invalidateWo();
      toast.success("Checklist e dados de campo atualizados!");
    },
    onError: (err) => toastProblemError(err, "Erro ao atualizar checklist"),
  });

  const uploadDemoPhotoMutation = useMutation({
    mutationFn: () =>
      workOrdersApi.uploadPhotoJson(workOrderId, {
        filename: `evidencia_rack_intelbras_${Date.now()}.jpg`,
        content_type: "image/jpeg",
      }),
    onSuccess: async (updated) => {
      await invalidateWo();
      toast.success("Foto de instalação enviada!", {
        description: `Total de fotos anexadas: ${updated.installation_photos_keys.length}`,
      });
    },
    onError: (err) => toastProblemError(err, "Erro no upload da foto"),
  });

  const uploadFilePhotoMutation = useMutation({
    mutationFn: (file: File) =>
      workOrdersApi.uploadPhotoFile(workOrderId, file),
    onSuccess: async (updated) => {
      await invalidateWo();
      toast.success("Arquivo de foto enviado!", {
        description: `Total de fotos anexadas: ${updated.installation_photos_keys.length}`,
      });
    },
    onError: (err) => toastProblemError(err, "Erro no upload do arquivo"),
  });

  const registerSerialMutation = useMutation({
    mutationFn: () =>
      workOrdersApi.registerSerial(workOrderId, {
        catalog_item_id: activeCatalogItemId,
        serial_number: serialNumberInput.trim(),
        channel_or_slot_label: channelLabelInput.trim(),
      }),
    onSuccess: async (created) => {
      setSerialNumberInput("");
      setChannelLabelDraft(null);
      await invalidateWo();
      toast.success(`S/N ${created.serial_number} registrado!`, {
        description: `${created.name_pt_br} · Garantia cliente até ${formatDatePtBr(created.client_warranty_until)}`,
      });
    },
    onError: (err) =>
      toastProblemError(err, "Falha ao registrar Número de Série"),
  });

  const completeMutation = useMutation({
    mutationFn: () =>
      workOrdersApi.complete(workOrderId, {
        cloud_p2p_id: cloudP2pId.trim() || null,
        notes: fieldNotes.trim() || null,
      }),
    onSuccess: async (completed) => {
      await invalidateWo();
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(
        "Ordem de Serviço Concluída & Garantia de 12 Meses Ativada!",
        {
          description: `Estoque baixado e certificado PDF gerado. Garantia até ${formatDatePtBr(completed.warranty_expires_at)}.`,
        }
      );
    },
    onError: (err) =>
      toastProblemError(
        err,
        "Requisitos de conclusão pendentes (Checklist, Foto ou S/N)"
      ),
  });

  if (woQuery.isLoading || !woQuery.data) {
    return (
      <div className="space-y-4 max-w-5xl mx-auto">
        <Skeleton className="h-12 w-72 rounded-xl bg-zinc-900" />
        <Skeleton className="h-96 w-full rounded-xl bg-zinc-900" />
      </div>
    );
  }

  const wo = woQuery.data;
  const isCompleted = wo.status === "COMPLETED";

  const checkedStepsCount = wo.checklist_json.filter(
    (s) => s.is_checked
  ).length;
  const allChecklistDone =
    wo.checklist_json.length > 0 &&
    checkedStepsCount === wo.checklist_json.length;
  const hasPhoto = wo.installation_photos_keys.length >= 1;
  const allSerialsSatisfied = wo.required_serials_summary.every(
    (r) => r.is_satisfied
  );

  const statusDot =
    wo.status === "COMPLETED"
      ? "bg-emerald-400"
      : wo.status === "IN_FIELD"
        ? "bg-sky-400"
        : "bg-amber-400";
  const statusText =
    wo.status === "COMPLETED"
      ? "text-emerald-400"
      : wo.status === "IN_FIELD"
        ? "text-sky-400"
        : "text-amber-400";

  const handleSimulateBarcodeScan = (): void => {
    const unsatisfied = wo.required_serials_summary.find(
      (r) => !r.is_satisfied
    );
    const target =
      unsatisfied ??
      wo.required_serials_summary.find(
        (r) => r.catalog_item_id === activeCatalogItemId
      ) ??
      wo.required_serials_summary[0];

    if (!target) return;
    setSelectedCatalogItemId(target.catalog_item_id);
    const nextIdx = target.registered_quantity + 1;
    const simulatedSn = generateRealisticSerial(target.sku, nextIdx);
    const simulatedChannel = suggestChannelLabel(target, nextIdx);
    setSerialNumberInput(simulatedSn);
    setChannelLabelDraft(simulatedChannel);
    toast.info(`Leitor Código de Barras / QR: ${simulatedSn}`, {
      description: `Identificado ${target.sku} -> ${simulatedChannel}`,
    });
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Top Header */}
      <div className="space-y-4">
        <Link
          href="/work-orders"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          <ArrowLeft className="size-3.5" />
          <span>Ordens de Serviço</span>
        </Link>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
                O.S. — {wo.customer.name}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusText}`}
              >
                <span className={`size-1.5 rounded-full ${statusDot}`} />
                {WORK_ORDER_STATUS_LABELS_PT_BR[wo.status]}
              </span>
            </div>
            <p className="text-xs text-zinc-500">
              WhatsApp: {wo.customer.phone_whatsapp} · Técnico:{" "}
              {wo.assigned_technician_name ?? "Equipe Técnica Bravo"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(wo.status === "PENDING" || wo.status === "SCHEDULED") && (
              <Button
                size="sm"
                variant="outline"
                disabled={startMutation.isPending}
                onClick={() => startMutation.mutate()}
                className="border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5"
              >
                <Play className="size-3.5" />
                Iniciar Execução em Campo
              </Button>
            )}

            {!isCompleted && (
              <Button
                size="sm"
                disabled={completeMutation.isPending}
                onClick={() => {
                  if (
                    !allChecklistDone ||
                    !hasPhoto ||
                    !allSerialsSatisfied
                  ) {
                    const missing: string[] = [];
                    if (!allChecklistDone) missing.push("etapas do checklist");
                    if (!hasPhoto) missing.push("ao menos 1 foto da instalação");
                    if (!allSerialsSatisfied) {
                      missing.push("registro de todos os números de série");
                    }
                    toast.warning("Ainda há pendências para concluir a O.S.", {
                      description: `Complete: ${missing.join(", ")}.`,
                    });
                    return;
                  }
                  completeMutation.mutate();
                }}
                className="bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5"
              >
                <CheckCircle2 className="size-3.5" />
                {completeMutation.isPending
                  ? "Finalizando O.S..."
                  : "Concluir Ordem de Serviço"}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* 3 Completion Guards Status Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
              Checklist Técnico
            </span>
            <span className="text-sm font-medium text-zinc-100 tabular-nums mt-0.5 block">
              {checkedStepsCount} de {wo.checklist_json.length} concluídos
            </span>
          </div>
          <ClipboardCheck
            className={`size-4 shrink-0 ${
              allChecklistDone ? "text-emerald-400" : "text-amber-400"
            }`}
          />
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
              Evidência Fotográfica
            </span>
            <span className="text-sm font-medium text-zinc-100 tabular-nums mt-0.5 block">
              {wo.installation_photos_keys.length} foto(s) (mín. 1)
            </span>
          </div>
          <Camera
            className={`size-4 shrink-0 ${
              hasPhoto ? "text-emerald-400" : "text-amber-400"
            }`}
          />
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-4 flex items-center justify-between gap-3">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-zinc-500 block">
              Números de Série
            </span>
            <span className="text-sm font-medium text-zinc-100 mt-0.5 block">
              {allSerialsSatisfied
                ? "100% registrados"
                : "Hardwares pendentes"}
            </span>
          </div>
          <QrCode
            className={`size-4 shrink-0 ${
              allSerialsSatisfied ? "text-emerald-400" : "text-amber-400"
            }`}
          />
        </div>
      </div>

      {/* Section 1: Interactive Field Checklist */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              1. Checklist de Instalação e Comissionamento
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Marque cada etapa concluída em campo. Todas as etapas são
              obrigatórias para encerramento.
            </p>
          </div>
          {!isCompleted && !allChecklistDone && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={checklistMutation.isPending}
              onClick={() =>
                checklistMutation.mutate({
                  steps: wo.checklist_json.map((s) => ({
                    step_id: s.step_id,
                    is_checked: true,
                  })),
                })
              }
              className="border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white shrink-0"
            >
              Marcar Todas as Etapas
            </Button>
          )}
        </div>

        <div className="space-y-2">
          {wo.checklist_json.map((step) => (
            <label
              key={step.step_id}
              className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-[#09090B] p-3.5 cursor-pointer hover:border-white/[0.12] transition-colors"
            >
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={step.is_checked}
                  disabled={isCompleted || checklistMutation.isPending}
                  onChange={(e) =>
                    checklistMutation.mutate({
                      step_id: step.step_id,
                      is_checked: e.target.checked,
                    })
                  }
                  className="size-4 rounded border-white/[0.2] bg-[#111113] accent-zinc-100"
                />
                <span
                  className={`text-sm ${
                    step.is_checked
                      ? "line-through text-zinc-500"
                      : "text-zinc-200 font-medium"
                  }`}
                >
                  {step.label_pt_br}
                </span>
              </div>
              {step.checked_at && (
                <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                  {formatDateTimePtBr(step.checked_at)}
                </span>
              )}
            </label>
          ))}
        </div>
      </div>

      {/* Section 2 & 3: Photos & Cloud P2P ID */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              2. Fotos da Instalação
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Envie fotos do rack organizador, conexões BNC/PoE e posicionamento
              das câmeras.
            </p>
          </div>

          {!isCompleted && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadDemoPhotoMutation.isPending}
                onClick={() => uploadDemoPhotoMutation.mutate()}
                className="border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 text-xs"
              >
                <Camera className="size-3.5" />
                {uploadDemoPhotoMutation.isPending
                  ? "Enviando..."
                  : "Anexar Foto Rápida (Demo)"}
              </Button>

              <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-white/[0.1] bg-[#09090B] text-xs font-medium text-zinc-200 cursor-pointer hover:bg-zinc-900 hover:text-white transition-colors">
                <Upload className="size-3.5" />
                Selecionar Arquivo...
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      uploadFilePhotoMutation.mutate(file);
                    }
                  }}
                />
              </label>
            </div>
          )}

          {wo.installation_photos_keys.length === 0 ? (
            <p className="text-xs text-zinc-500">
              Nenhuma foto enviada ainda. Adicione pelo menos 1 foto para liberar
              a conclusão da O.S.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {wo.installation_photos_keys.map((key, idx) => {
                const presignedUrl = wo.installation_photo_urls[idx];
                return (
                  <div
                    key={key}
                    className="rounded-lg border border-white/[0.06] bg-[#09090B] p-2.5 flex flex-col justify-between text-xs gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] truncate max-w-[200px] text-zinc-400">
                        #{idx + 1}: {key.split("/").pop()}
                      </span>
                      <span className="text-[10px] text-emerald-400 font-medium shrink-0">
                        Salva
                      </span>
                    </div>

                    {presignedUrl ? (
                      <a
                        href={presignedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative block aspect-video w-full overflow-hidden rounded bg-zinc-900 border border-white/[0.06]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={presignedUrl}
                          alt={`Foto de Instalação #${idx + 1}`}
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-zinc-100 text-[11px] font-medium">
                          Abrir Foto Original ↗
                        </div>
                      </a>
                    ) : (
                      <div className="aspect-video w-full rounded bg-zinc-900 border border-white/[0.06] flex items-center justify-center text-zinc-500 text-[11px]">
                        Preview Indisponível
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              3. Intelbras Cloud P2P & Observações
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Código QR de acesso remoto no app Intelbras ISIC Lite / Sim Next.
            </p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-zinc-300">
                  ID Intelbras Cloud P2P
                </Label>
                {!isCompleted && (
                  <button
                    type="button"
                    onClick={() =>
                      setCloudP2pIdDraft(
                        `ITB-P2P-MHDX-${Math.random().toString(36).substring(2, 8).toUpperCase()}`
                      )
                    }
                    className="text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
                  >
                    Gerar ID P2P Simulado
                  </button>
                )}
              </div>
              <Input
                value={cloudP2pId}
                disabled={isCompleted}
                onChange={(e) => setCloudP2pIdDraft(e.target.value)}
                placeholder="Ex.: ITB-P2P-MHDX-9A8B7C"
                className="h-9 text-xs font-mono bg-[#09090B] border-white/[0.1] text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">
                Notas de Campo do Técnico
              </Label>
              <Input
                value={fieldNotes}
                disabled={isCompleted}
                onChange={(e) => setFieldNotesDraft(e.target.value)}
                placeholder="Ex.: DVR instalado no rack da portaria com nobreak..."
                className="h-9 text-xs bg-[#09090B] border-white/[0.1] text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
              />
            </div>

            {!isCompleted && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={checklistMutation.isPending}
                onClick={() =>
                  checklistMutation.mutate({
                    cloud_p2p_id: cloudP2pId.trim() || null,
                    notes: fieldNotes.trim() || null,
                  })
                }
                className="w-full h-9 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs"
              >
                Salvar P2P ID & Observações
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Section 4: Hardware Serial Number Vault */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              4. Registro de Números de Série & Garantia
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Todos os DVRs, HDs e Câmeras exigem registro do Número de Série
              vinculado ao canal/slot antes da conclusão da O.S.
            </p>
          </div>

          {!isCompleted && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSimulateBarcodeScan}
              className="border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white gap-1.5 text-xs shrink-0"
            >
              <ScanBarcode className="size-3.5" />
              Simular Leitura (Próximo Pendente)
            </Button>
          )}
        </div>

        {/* Required Serials Progress Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {wo.required_serials_summary.map((reqItem) => (
            <div
              key={reqItem.catalog_item_id}
              className="rounded-lg border border-white/[0.06] bg-[#09090B] p-3 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-medium text-zinc-100">
                  {reqItem.sku}
                </span>
                <span
                  className={`tabular-nums font-medium ${
                    reqItem.is_satisfied ? "text-emerald-400" : "text-amber-400"
                  }`}
                >
                  {reqItem.registered_quantity} / {reqItem.required_quantity} S/N
                </span>
              </div>
              <p className="text-zinc-400 truncate">{reqItem.name_pt_br}</p>
            </div>
          ))}
        </div>

        {/* Serial Registration Form */}
        {!isCompleted && (
          <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-5 space-y-1.5">
              <Label className="text-xs text-zinc-300">Equipamento (SKU)</Label>
              <SimpleSelect
                value={activeCatalogItemId}
                onValueChange={(id) => {
                  setSelectedCatalogItemId(id);
                  const found = wo.required_serials_summary.find(
                    (r) => r.catalog_item_id === id
                  );
                  if (found) {
                    setChannelLabelDraft(
                      suggestChannelLabel(found, found.registered_quantity + 1)
                    );
                  }
                }}
                className="h-9 bg-[#111113]"
                options={wo.required_serials_summary.map((r) => ({
                  value: r.catalog_item_id,
                  label: `[${r.sku}] ${r.name_pt_br} (${r.registered_quantity}/${r.required_quantity})`,
                }))}
              />
            </div>

            <div className="sm:col-span-3 space-y-1.5">
              <Label className="text-xs text-zinc-300">
                Número de Série (S/N)
              </Label>
              <Input
                value={serialNumberInput}
                onChange={(e) => setSerialNumberInput(e.target.value)}
                placeholder="Ex.: ITB-MHDX1108-98F2A"
                className="h-9 bg-[#111113] border-white/[0.1] text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs text-zinc-300">Canal / Slot</Label>
              <Input
                value={channelLabelInput}
                onChange={(e) => setChannelLabelDraft(e.target.value)}
                placeholder="Ex.: BNC-01 / SATA-01"
                className="h-9 bg-[#111113] border-white/[0.1] text-xs font-mono text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
              />
            </div>

            <div className="sm:col-span-2">
              <Button
                type="button"
                disabled={
                  registerSerialMutation.isPending ||
                  !activeCatalogItemId ||
                  serialNumberInput.trim().length < 3 ||
                  channelLabelInput.trim().length < 1
                }
                onClick={() => registerSerialMutation.mutate()}
                className="w-full h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
              >
                Registrar S/N
              </Button>
            </div>
          </div>
        )}

        {/* Registered Serials Table */}
        {wo.installed_serials.length > 0 && (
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
                    Equipamento
                  </TableHead>
                  <TableHead className="text-xs text-zinc-400">
                    Categoria
                  </TableHead>
                  <TableHead className="text-xs text-zinc-400">
                    Garantia Cliente (12m)
                  </TableHead>
                  <TableHead className="text-xs text-zinc-400">
                    Garantia Distribuidor
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-white/[0.06]">
                {wo.installed_serials.map((sn) => (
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
                    <TableCell className="text-xs font-medium text-zinc-200">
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
  );
}
