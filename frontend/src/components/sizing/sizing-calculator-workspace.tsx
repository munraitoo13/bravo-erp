"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bolt,
  Calculator,
  CheckCircle2,
  Cpu,
  FilePlus2,
  HardDrive,
  PackageOpen,
  Plus,
  Trash2,
} from "lucide-react";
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
import {
  ApiProblemError,
  SIZING_DRAFT_STORAGE_KEY,
  catalogApi,
  quotesApi,
  sizingApi,
  toastProblemError,
} from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatProblemForUser } from "@/lib/error-messages";
import { CATEGORY_LABELS_PT_BR, formatCentsToBrl } from "@/lib/formatters";
import {
  type CablingMode,
  type CameraGroupRequest,
  type CameraTechnology,
  type Codec,
  type Fps,
  type Resolution,
  type SizingCalculateResponse,
  isSizingBomOwnerLine,
  isSizingOwnerResponse,
} from "@/types/api";

const INITIAL_GROUPS: CameraGroupRequest[] = [
  {
    group_label: "Perímetro Externo (Analógico Multi-HD)",
    technology: "ANALOG",
    count: 6,
    resolution: "1080p",
    fps: 20,
    codec: "H.265+",
    retention_days: 15,
    recording_hours_per_day: 24,
    cabling_mode: "BALUN_UTP",
    average_cable_meters: 40,
    form_factor: "BULLET",
  },
  {
    group_label: "Portaria & Hall Social (IP PoE)",
    technology: "IP",
    count: 2,
    resolution: "4MP",
    fps: 30,
    codec: "H.265+",
    retention_days: 15,
    recording_hours_per_day: 24,
    cabling_mode: "BALUN_UTP",
    average_cable_meters: 35,
    form_factor: "DOME",
  },
];

export interface SizingDraftSnapshot {
  readonly camera_groups: readonly CameraGroupRequest[];
  readonly calculation: SizingCalculateResponse;
  readonly saved_at: string;
}

const inputDarkClass =
  "h-8 bg-[#111113] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";
const selectDarkClass = "h-8 bg-[#111113]";

export function SizingCalculatorWorkspace({
  mode = "standalone",
}: {
  readonly mode?: "standalone" | "quote-builder";
}): React.JSX.Element {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [groups, setGroups] = useState<CameraGroupRequest[]>(INITIAL_GROUPS);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>("");
  const [validDays, setValidDays] = useState<number>(15);
  const [calculationResult, setCalculationResult] =
    useState<SizingCalculateResponse | null>(null);
  const [calculationError, setCalculationError] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ["catalog"],
    queryFn: () => catalogApi.list(),
    enabled: Boolean(user),
  });

  const hasCatalogItems = (catalogQuery.data?.length ?? 0) > 0;
  const isCatalogEmpty = catalogQuery.isSuccess && !hasCatalogItems;

  const customersQuery = useQuery({
    queryKey: ["customers"],
    queryFn: () => quotesApi.listCustomers(),
    enabled: Boolean(user),
  });

  const activeCustomerId =
    selectedCustomerId || customersQuery.data?.[0]?.id || "";

  const calculateMutation = useMutation({
    mutationFn: (cameraGroups: readonly CameraGroupRequest[]) =>
      sizingApi.calculate({ camera_groups: cameraGroups }),
    onSuccess: (data) => {
      setCalculationError(null);
      setCalculationResult(data);
    },
    onError: (err) => {
      setCalculationResult(null);
      if (err instanceof ApiProblemError) {
        const friendly = formatProblemForUser(
          err.problem,
          "Não foi possível calcular o dimensionamento"
        );
        setCalculationError(friendly.description);
        return;
      }
      setCalculationError(
        "Não foi possível calcular o dimensionamento. Tente novamente."
      );
    },
  });

  const initialCalcTriggered = useRef(false);
  useEffect(() => {
    if (user && hasCatalogItems && !initialCalcTriggered.current) {
      initialCalcTriggered.current = true;
      calculateMutation.mutate(INITIAL_GROUPS);
    }
  }, [user, hasCatalogItems, calculateMutation]);

  const createQuoteMutation = useMutation({
    mutationFn: async () => {
      if (!calculationResult) {
        throw new Error("Execute o dimensionamento antes de criar o orçamento.");
      }
      if (!activeCustomerId) {
        throw new Error("Selecione um cliente para emitir o orçamento.");
      }
      return quotesApi.create({
        customer_id: activeCustomerId,
        valid_days: validDays,
        sizing_input_json: {
          camera_groups: groups,
          topology: calculationResult.topology,
          storage: calculationResult.storage,
          electrical: calculationResult.electrical,
        },
        items: calculationResult.bom_items.map((item) => ({
          catalog_item_id: item.catalog_item_id,
          quantity: item.quantity,
          unit_sale_cents: item.unit_sale_cents,
          is_auto_derived: item.is_auto_derived,
        })),
      });
    },
    onSuccess: async (createdQuote) => {
      await queryClient.invalidateQueries({ queryKey: ["quotes"] });
      toast.success("Orçamento Comercial criado com sucesso!", {
        description: `Proposta para ${createdQuote.customer.name} no valor de ${formatCentsToBrl(createdQuote.total_sale_cents)}.`,
      });
      router.push(`/quotes/${createdQuote.id}`);
    },
    onError: (err) => {
      toastProblemError(
        err,
        "Falha ao criar orçamento a partir do dimensionamento"
      );
    },
  });

  const handleOpenInQuoteBuilder = (): void => {
    if (!calculationResult) return;
    const snapshot: SizingDraftSnapshot = {
      camera_groups: groups,
      calculation: calculationResult,
      saved_at: new Date().toISOString(),
    };
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        SIZING_DRAFT_STORAGE_KEY,
        JSON.stringify(snapshot)
      );
    }
    toast.info("Dimensionamento carregado no Construtor de Propostas");
    router.push("/quotes/new?from=sizing");
  };

  const updateGroup = <K extends keyof CameraGroupRequest>(
    index: number,
    field: K,
    value: CameraGroupRequest[K]
  ): void => {
    setGroups((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item
      )
    );
  };

  const addGroup = (): void => {
    setGroups((prev) => [
      ...prev,
      {
        group_label: `Grupo de Câmeras #${prev.length + 1}`,
        technology: "ANALOG",
        count: 4,
        resolution: "1080p",
        fps: 20,
        codec: "H.265+",
        retention_days: 15,
        recording_hours_per_day: 24,
        cabling_mode: "BALUN_UTP",
        average_cable_meters: 35,
        form_factor: "BULLET",
      },
    ]);
  };

  const removeGroup = (index: number): void => {
    if (groups.length <= 1) return;
    setGroups((prev) => prev.filter((_, idx) => idx !== index));
  };

  const applyPresetScenario = (
    preset: "hybrid_mhdx" | "voltage_drop" | "high_retention"
  ): void => {
    let nextGroups: CameraGroupRequest[];
    if (preset === "hybrid_mhdx") {
      nextGroups = [
        {
          group_label: "Estacionamento & Muros (7x Analógicas BNC)",
          technology: "ANALOG",
          count: 7,
          resolution: "1080p",
          fps: 20,
          codec: "H.265+",
          retention_days: 15,
          recording_hours_per_day: 24,
          cabling_mode: "BALUN_UTP",
          average_cable_meters: 35,
          form_factor: "BULLET",
        },
        {
          group_label: "Acessos & Portaria (3x IP PoE c/ Conversão BNC->IP)",
          technology: "IP",
          count: 3,
          resolution: "1080p",
          fps: 30,
          codec: "H.265+",
          retention_days: 15,
          recording_hours_per_day: 24,
          cabling_mode: "BALUN_UTP",
          average_cable_meters: 40,
          form_factor: "DOME",
        },
      ];
    } else if (preset === "voltage_drop") {
      nextGroups = [
        {
          group_label:
            "Galpão Logístico Distante (Cabo UTP 135m -> Alerta < 10.8V)",
          technology: "ANALOG",
          count: 8,
          resolution: "4MP",
          fps: 20,
          codec: "H.265+",
          retention_days: 15,
          recording_hours_per_day: 24,
          cabling_mode: "BALUN_UTP",
          average_cable_meters: 135,
          form_factor: "BULLET",
        },
      ];
    } else {
      nextGroups = [
        {
          group_label: "CFTV Industrial 4MP Alta Retenção (30 Dias -> 2 SATA)",
          technology: "ANALOG",
          count: 14,
          resolution: "4MP",
          fps: 30,
          codec: "H.265",
          retention_days: 30,
          recording_hours_per_day: 24,
          cabling_mode: "COAXIAL",
          average_cable_meters: 45,
          form_factor: "BULLET",
        },
      ];
    }
    setGroups(nextGroups);
    calculateMutation.mutate(nextGroups);
  };

  return (
    <div className="space-y-6">
      {/* Header & Presets */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">
            {mode === "quote-builder"
              ? "Construtor de Proposta & Dimensionamento"
              : "Dimensionamento Técnico CFTV"}
          </h1>
          <p className="text-sm text-zinc-400">
            Cálculo de armazenamento, topologia híbrida, carga elétrica e
            derivação automática de materiais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500 mr-1">Cenários:</span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={isCatalogEmpty}
            onClick={() => applyPresetScenario("hybrid_mhdx")}
            className="border-white/[0.1] bg-[#111113] text-zinc-300 hover:bg-zinc-900 hover:text-white"
          >
            7 BNC + 3 IP (Híbrido)
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={isCatalogEmpty}
            onClick={() => applyPresetScenario("voltage_drop")}
            className="border-white/[0.1] bg-[#111113] text-zinc-300 hover:bg-zinc-900 hover:text-white"
          >
            Lance 135m (Queda de Tensão)
          </Button>
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={isCatalogEmpty}
            onClick={() => applyPresetScenario("high_retention")}
            className="border-white/[0.1] bg-[#111113] text-zinc-300 hover:bg-zinc-900 hover:text-white"
          >
            14x 4MP 30 Dias (2 SATA)
          </Button>
        </div>
      </div>

      {/* Camera Groups Builder */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              1. Grupos de Câmeras & Parâmetros de Gravação
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Configure tecnologia, resolução, taxa de quadros, codec, dias de
              retenção e metragem média de cabo.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={addGroup}
              className="gap-1.5 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs h-8"
            >
              <Plus className="size-3.5" />
              Adicionar Grupo
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={calculateMutation.isPending || isCatalogEmpty}
              onClick={() => calculateMutation.mutate(groups)}
              className="bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 text-xs h-8"
            >
              <Calculator className="size-3.5" />
              {calculateMutation.isPending
                ? "Calculando..."
                : "Recalcular Engenharia"}
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          {groups.map((group, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-white/[0.06] bg-[#09090B] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
                  <span className="text-[11px] font-mono text-zinc-400 px-2 py-0.5 rounded border border-white/[0.08] bg-[#111113] shrink-0">
                    #{idx + 1}
                  </span>
                  <Input
                    value={group.group_label}
                    onChange={(e) =>
                      updateGroup(idx, "group_label", e.target.value)
                    }
                    className="h-8 bg-[#111113] border-white/[0.1] text-xs font-medium text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0 max-w-md"
                    placeholder="Identificação do grupo de câmeras"
                  />
                </div>

                {groups.length > 1 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() => removeGroup(idx)}
                    className="text-zinc-400 hover:text-red-400 hover:bg-transparent gap-1"
                  >
                    <Trash2 className="size-3.5" />
                    Remover
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">
                    Tecnologia
                  </Label>
                  <SimpleSelect
                    value={group.technology}
                    onValueChange={(val) =>
                      updateGroup(idx, "technology", val as CameraTechnology)
                    }
                    className={selectDarkClass}
                    options={[
                      { value: "ANALOG", label: "Analógica (BNC)" },
                      { value: "IP", label: "IP (PoE RJ45)" },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">
                    Qtd. Câmeras
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={64}
                    value={group.count}
                    onChange={(e) =>
                      updateGroup(
                        idx,
                        "count",
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    }
                    className={`${inputDarkClass} tabular-nums`}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Resolução</Label>
                  <SimpleSelect
                    value={group.resolution}
                    onValueChange={(val) =>
                      updateGroup(idx, "resolution", val as Resolution)
                    }
                    className={selectDarkClass}
                    options={[
                      { value: "720p", label: "720p (1 MP)" },
                      { value: "1080p", label: "1080p (2 MP)" },
                      { value: "4MP", label: "4MP (2K)" },
                      { value: "4K", label: "4K (8 MP)" },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">FPS</Label>
                  <SimpleSelect
                    value={String(group.fps)}
                    onValueChange={(val) =>
                      updateGroup(idx, "fps", Number(val) as Fps)
                    }
                    className={selectDarkClass}
                    options={[
                      { value: "15", label: "15 FPS" },
                      { value: "20", label: "20 FPS" },
                      { value: "30", label: "30 FPS" },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Codec</Label>
                  <SimpleSelect
                    value={group.codec}
                    onValueChange={(val) =>
                      updateGroup(idx, "codec", val as Codec)
                    }
                    className={selectDarkClass}
                    options={[
                      { value: "H.265+", label: "H.265+ Smart" },
                      { value: "H.265", label: "H.265 Padrão" },
                      { value: "H.264", label: "H.264 Legado" },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">
                    Retenção (Dias)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={group.retention_days}
                    onChange={(e) =>
                      updateGroup(
                        idx,
                        "retention_days",
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    }
                    className={`${inputDarkClass} tabular-nums`}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">
                    Cabeamento
                  </Label>
                  <SimpleSelect
                    value={group.cabling_mode}
                    onValueChange={(val) =>
                      updateGroup(idx, "cabling_mode", val as CablingMode)
                    }
                    disabled={group.technology === "IP"}
                    className={selectDarkClass}
                    options={[
                      { value: "BALUN_UTP", label: "UTP + Balun" },
                      { value: "COAXIAL", label: "Coaxial 4mm" },
                    ]}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">
                    Distância (m)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    value={group.average_cable_meters}
                    onChange={(e) =>
                      updateGroup(
                        idx,
                        "average_cable_meters",
                        Math.max(1, Number(e.target.value) || 1)
                      )
                    }
                    className={`${inputDarkClass} tabular-nums`}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Empty Catalog Inline State */}
      {isCatalogEmpty && (
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="size-9 rounded-lg border border-white/[0.08] bg-[#09090B] flex items-center justify-center shrink-0">
              <PackageOpen className="size-4 text-zinc-400" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-zinc-100">
                Catálogo sem equipamentos
              </h3>
              <p className="text-xs text-zinc-400">
                Para calcular o dimensionamento automático, cadastre equipamentos
                (gravador, câmeras e HD) no catálogo da sua empresa.
              </p>
            </div>
          </div>

          <Link href="/catalog" className="shrink-0">
            <Button
              size="sm"
              className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
            >
              Ir para o Catálogo
            </Button>
          </Link>
        </div>
      )}

      {/* Inline Calculation Feedback */}
      {calculationError && !isCatalogEmpty && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-5 flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="size-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-medium text-amber-300">
              Não foi possível dimensionar esta configuração
            </div>
            <p className="text-zinc-300">{calculationError}</p>
          </div>
        </div>
      )}

      {/* Engineering Results */}
      {calculationResult && (
        <>
          {/* Voltage Drop Warning Banner */}
          {calculationResult.electrical.voltage_drop_warnings.length > 0 && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/[0.06] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-400">
                <AlertTriangle className="size-4 shrink-0" />
                Alerta de Engenharia: Queda de Tensão Crítica Detectada ({"< "}
                10.8V DC)
              </div>
              <div className="space-y-2">
                {calculationResult.electrical.voltage_drop_warnings.map(
                  (warn, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-red-500/20 bg-[#09090B] p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-zinc-100">
                          {warn.group_label} ({warn.distance_meters}m ·{" "}
                          {warn.cabling_mode})
                        </span>
                        <span className="font-mono text-red-400 tabular-nums font-medium">
                          Tensão na Câmera:{" "}
                          {warn.voltage_at_load_volts.toFixed(2)}V (ΔV ={" "}
                          {warn.voltage_drop_volts.toFixed(2)}V)
                        </span>
                      </div>
                      <p className="text-zinc-400">
                        {warn.recommendation_pt_br}
                      </p>
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* 3-Card Technical Summary: Topology, Storage, Electrical */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Topology Card */}
            <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Topologia MHDX / NVR</span>
                <Cpu className="size-4 text-zinc-500" />
              </div>
              <div className="text-base font-semibold text-zinc-100 font-mono">
                {calculationResult.topology.selected_recorder_sku}
              </div>

              <div className="space-y-2 text-xs">
                <div className="w-full bg-zinc-800 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-zinc-200 h-full transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        calculationResult.topology.channel_utilization_percent
                      )}%`,
                    }}
                  />
                </div>
                <div className="flex justify-between text-zinc-400 tabular-nums">
                  <span>
                    Ocupação: {calculationResult.topology.total_cameras_count} /{" "}
                    {calculationResult.topology.total_supported_channels} canais
                  </span>
                  <span className="font-medium text-zinc-100">
                    {calculationResult.topology.channel_utilization_percent.toFixed(
                      0
                    )}
                    %
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-2.5">
                    <span className="block text-[11px] text-zinc-500">
                      Portas BNC Usadas
                    </span>
                    <span className="font-medium text-zinc-100 tabular-nums">
                      {calculationResult.topology.bnc_channels_used_by_analog} /{" "}
                      {calculationResult.topology.native_bnc_channels}
                    </span>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#09090B] p-2.5">
                    <span className="block text-[11px] text-zinc-500">
                      BNC p/ IP
                    </span>
                    <span className="font-medium text-zinc-100 tabular-nums">
                      {calculationResult.topology.bnc_channels_converted_to_ip}{" "}
                      canal(is)
                    </span>
                  </div>
                </div>
                <p className="text-zinc-500 tabular-nums pt-1">
                  Banda de Entrada:{" "}
                  <span className="text-zinc-200 font-medium">
                    {calculationResult.topology.total_incoming_bandwidth_mbps.toFixed(
                      1
                    )}{" "}
                    Mbps
                  </span>{" "}
                  (Máx: {calculationResult.topology.max_incoming_bandwidth_mbps}{" "}
                  Mbps)
                </p>
              </div>
            </div>

            {/* Storage Card */}
            <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Armazenamento 24x7 (WD Purple)</span>
                <HardDrive className="size-4 text-zinc-500" />
              </div>
              <div className="text-base font-semibold text-zinc-100 tabular-nums">
                {calculationResult.storage.total_selected_tb} TB Alocados (
                {calculationResult.storage.sata_slots_used}x SATA)
              </div>

              <div className="space-y-2 text-xs text-zinc-400">
                <div className="flex justify-between">
                  <span>Volume Bruto de Vídeo</span>
                  <span className="text-zinc-100 font-medium tabular-nums">
                    {calculationResult.storage.raw_retention_gb.toFixed(1)} GB
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Com Margem (+15%)</span>
                  <span className="text-zinc-100 font-medium tabular-nums">
                    {calculationResult.storage.total_required_gb_with_margin.toFixed(
                      1
                    )}{" "}
                    GB ({calculationResult.storage.required_nominal_tb} TB)
                  </span>
                </div>
                <div className="pt-1 space-y-1.5">
                  {calculationResult.storage.selected_hdds.map((hdd) => (
                    <div
                      key={hdd.sku}
                      className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#09090B] px-3 py-2 text-zinc-200"
                    >
                      <span className="font-mono text-[11px]">
                        {hdd.quantity}x {hdd.sku} ({hdd.capacity_tb}TB)
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatCentsToBrl(hdd.total_sale_price_cents)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Electrical & Cabling Card */}
            <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>Carga Elétrica 12V / PoE & Cabos</span>
                <Bolt className="size-4 text-zinc-500" />
              </div>
              <div className="text-base font-semibold text-zinc-100 tabular-nums">
                {calculationResult.electrical.analog_required_current_amps_with_headroom.toFixed(
                  2
                )}{" "}
                A (12V) ·{" "}
                {calculationResult.electrical.ip_required_poe_watts_with_headroom.toFixed(
                  1
                )}{" "}
                W (PoE)
              </div>

              <div className="space-y-2 text-xs text-zinc-400">
                <div className="flex justify-between">
                  <span>Corrente IR Ativo (+30%)</span>
                  <span className="text-zinc-100 font-medium tabular-nums">
                    {calculationResult.electrical.analog_required_current_amps_with_headroom.toFixed(
                      2
                    )}{" "}
                    A
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Orçamento PoE (+25%)</span>
                  <span className="text-zinc-100 font-medium tabular-nums">
                    {calculationResult.electrical.ip_required_poe_watts_with_headroom.toFixed(
                      1
                    )}{" "}
                    W
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Cabo UTP Cat5e (+15%)</span>
                  <span className="text-zinc-100 font-medium tabular-nums">
                    {calculationResult.electrical.utp_cable_meters_with_slack}m (
                    {calculationResult.electrical.utp_cable_boxes_305m} cx 305m)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Cabo Coaxial 4mm (+15%)</span>
                  <span className="text-zinc-100 font-medium tabular-nums">
                    {
                      calculationResult.electrical
                        .coaxial_cable_meters_with_slack
                    }
                    m ({calculationResult.electrical.coaxial_cable_rolls_100m}{" "}
                    rl 100m)
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Auto-Derived BOM Table & 1-Click Proposal Creation */}
          <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  2. Lista de Materiais (BOM) & Fechamento Comercial
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Inclui gravador, HDs, câmeras, fontes, switches PoE, baluns,
                  conectores, cabos e mão de obra.
                </p>
              </div>

              {/* Financial Summary Banner */}
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-white/[0.08] bg-[#09090B] px-4 py-2.5">
                {isSizingOwnerResponse(calculationResult) && (
                  <>
                    <div>
                      <span className="text-[10px] text-zinc-500 block uppercase tracking-wider">
                        Custo Total
                      </span>
                      <span className="text-sm font-medium text-zinc-200 tabular-nums">
                        {formatCentsToBrl(calculationResult.total_cost_cents)}
                      </span>
                    </div>
                    <div className="h-6 w-px bg-white/[0.08]" />
                    <div>
                      <span className="text-[10px] text-zinc-500 block uppercase tracking-wider">
                        Margem Bruta
                      </span>
                      <span className="text-sm font-medium text-emerald-400 tabular-nums">
                        {Number(calculationResult.margin_percent).toFixed(2)}%
                      </span>
                    </div>
                    <div className="h-6 w-px bg-white/[0.08]" />
                  </>
                )}
                <div>
                  <span className="text-[10px] text-zinc-500 block uppercase tracking-wider">
                    Preço Total de Venda
                  </span>
                  <span className="text-base font-semibold text-zinc-100 tabular-nums">
                    {formatCentsToBrl(calculationResult.total_sale_cents)}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.06] overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#09090B] border-white/[0.06] hover:bg-[#09090B]">
                    <TableHead className="text-xs text-zinc-400">SKU</TableHead>
                    <TableHead className="text-xs text-zinc-400">
                      Equipamento / Material
                    </TableHead>
                    <TableHead className="text-xs text-zinc-400">
                      Categoria
                    </TableHead>
                    <TableHead className="text-center text-xs text-zinc-400">
                      Estoque
                    </TableHead>
                    <TableHead className="text-right text-xs text-zinc-400">
                      Qtd.
                    </TableHead>
                    {isOwner && (
                      <TableHead className="text-right text-xs text-zinc-400">
                        Custo Unit.
                      </TableHead>
                    )}
                    <TableHead className="text-right text-xs text-zinc-400">
                      Venda Unit.
                    </TableHead>
                    <TableHead className="text-right text-xs text-zinc-400">
                      Subtotal
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-white/[0.06]">
                  {calculationResult.bom_items.map((line) => (
                    <TableRow
                      key={`${line.role}-${line.sku}`}
                      className="border-white/[0.06] hover:bg-white/[0.02]"
                    >
                      <TableCell className="font-mono text-xs font-medium text-zinc-200">
                        {line.sku}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-xs text-zinc-100">
                          {line.name_pt_br}
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          {line.notes_pt_br}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-zinc-400">
                        {CATEGORY_LABELS_PT_BR[line.category]}
                      </TableCell>
                      <TableCell className="text-center text-xs">
                        <span
                          className={`inline-flex items-center gap-1.5 tabular-nums font-medium ${
                            line.available_stock_quantity >= line.quantity
                              ? "text-emerald-400"
                              : "text-red-400"
                          }`}
                        >
                          <span
                            className={`size-1.5 rounded-full ${
                              line.available_stock_quantity >= line.quantity
                                ? "bg-emerald-400"
                                : "bg-red-400"
                            }`}
                          />
                          {line.available_stock_quantity} un.
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-medium text-xs text-zinc-100 tabular-nums">
                        {line.quantity}
                      </TableCell>
                      {isOwner && (
                        <TableCell className="text-right text-xs text-zinc-400 tabular-nums">
                          {isSizingBomOwnerLine(line)
                            ? formatCentsToBrl(line.unit_cost_cents)
                            : "—"}
                        </TableCell>
                      )}
                      <TableCell className="text-right text-xs text-zinc-300 tabular-nums">
                        {formatCentsToBrl(line.unit_sale_cents)}
                      </TableCell>
                      <TableCell className="text-right font-medium text-xs text-zinc-100 tabular-nums">
                        {formatCentsToBrl(line.line_total_sale_cents)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Action Bar: Create Quote from Sizing */}
            <div className="rounded-lg border border-white/[0.08] bg-[#09090B] p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-xl">
                <div className="space-y-1.5">
                  <Label className="text-xs text-zinc-300">
                    Cliente Destinatário
                  </Label>
                  <SimpleSelect
                    value={activeCustomerId}
                    onValueChange={setSelectedCustomerId}
                    className="h-9 bg-[#111113]"
                    options={(customersQuery.data ?? []).map((c) => ({
                      value: c.id,
                      label: `${c.name} (${c.document_cpf_cnpj})`,
                    }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-zinc-300">
                    Validade Comercial (Dias)
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={180}
                    value={validDays}
                    onChange={(e) =>
                      setValidDays(Math.max(1, Number(e.target.value) || 15))
                    }
                    className="h-9 bg-[#111113] border-white/[0.1] text-xs text-zinc-100 tabular-nums focus-visible:border-zinc-400 focus-visible:ring-0"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {mode === "standalone" && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleOpenInQuoteBuilder}
                    className="gap-1.5 h-9 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-zinc-900 hover:text-white text-xs"
                  >
                    <FilePlus2 className="size-3.5" />
                    Personalizar no Construtor
                  </Button>
                )}

                {isOwner ? (
                  <Button
                    type="button"
                    disabled={
                      createQuoteMutation.isPending || !activeCustomerId
                    }
                    onClick={() => createQuoteMutation.mutate()}
                    className="bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 h-9 text-xs"
                  >
                    <CheckCircle2 className="size-3.5" />
                    {createQuoteMutation.isPending
                      ? "Emitindo Orçamento..."
                      : "Criar Orçamento a partir do Dimensionamento"}
                  </Button>
                ) : (
                  <span className="text-xs text-zinc-400 px-3 py-1.5 rounded-lg border border-white/[0.06] bg-[#111113]">
                    Acesso restrito ao Proprietário para emitir propostas
                  </span>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
