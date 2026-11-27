"use client";

import React, { useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { catalogApi, toastProblemError } from "@/lib/api-client";
import { CATEGORY_LABELS_PT_BR } from "@/lib/formatters";
import {
  centsToBrlInput,
  formatCentsInput,
  parseBrlInputToCents,
} from "@/lib/input-masks";
import type {
  CatalogCategory,
  CatalogItemOwnerResponse,
} from "@/types/api";

type CodecOption = "H.264" | "H.265" | "H.265+";
type ResolutionOption = "720p" | "1080p" | "4MP" | "4K";
type FpsOption = 15 | 20 | 30;
type AnalogFormFactor = "BULLET" | "DOME";
type IpFormFactor = "BULLET" | "DOME" | "SPEED_DOME";
type PoeStandardOption = "802.3af" | "802.3at";
type CableTypeOption = "UTP_CAT5E" | "UTP_CAT6" | "COAXIAL_BIPOLAR_4MM";
type AccessorySubTypeOption =
  | "PASSIVE_BALUN_PAIR"
  | "CONNECTOR_BNC_MALE"
  | "CONNECTOR_P4_MALE"
  | "CONNECTOR_RJ45"
  | "JUNCTION_BOX_VBOX"
  | "LABOR_POINT_INSTALL";

interface CatalogSpecsState {
  // DVR
  readonly native_bnc_channels: 4 | 8 | 16 | 32;
  readonly extra_ip_channels: number;
  readonly supports_bnc_to_ip_conversion: boolean;
  readonly max_sata_slots: number;
  readonly max_tb_per_slot: number;
  readonly max_incoming_bandwidth_mbps: number;
  readonly is_pure_nvr: boolean;
  readonly supported_codecs: readonly CodecOption[];
  // Cameras
  readonly resolution: ResolutionOption;
  readonly max_fps: FpsOption;
  readonly ir_range_meters: number;
  readonly ir_current_draw_ma: number;
  readonly nominal_voltage_vdc: number;
  readonly min_operating_voltage_vdc: number;
  readonly form_factor: IpFormFactor;
  readonly poe_standard: PoeStandardOption;
  readonly max_power_watts: number;
  // HDD
  readonly capacity_tb: 1 | 2 | 4 | 6 | 8 | 10 | 12 | 16;
  readonly usable_capacity_gb: number;
  readonly surveillance_grade: boolean;
  // Power Supply
  readonly output_voltage_vdc: number;
  readonly max_current_amps: 5 | 10 | 20 | 30;
  // PoE Switch
  readonly poe_ports: 4 | 8 | 16 | 24;
  readonly uplink_ports: number;
  readonly total_poe_budget_watts: number;
  readonly supports_extend_250m: boolean;
  // Cable
  readonly cable_type: CableTypeOption;
  readonly roll_length_meters: 100 | 305;
  readonly dc_resistance_ohm_per_meter: number;
  readonly is_pure_copper: boolean;
  // Generic Accessory
  readonly sub_type: AccessorySubTypeOption;
  readonly units_per_package: number;
  // Shared
  readonly requires_serial_number: boolean;
  readonly distributor_warranty_months: number;
}

const BASE_SPECS_DEFAULTS: CatalogSpecsState = {
  native_bnc_channels: 8,
  extra_ip_channels: 2,
  supports_bnc_to_ip_conversion: true,
  max_sata_slots: 1,
  max_tb_per_slot: 16,
  max_incoming_bandwidth_mbps: 48,
  is_pure_nvr: false,
  supported_codecs: ["H.264", "H.265", "H.265+"],
  resolution: "1080p",
  max_fps: 30,
  ir_range_meters: 20,
  ir_current_draw_ma: 350,
  nominal_voltage_vdc: 12.0,
  min_operating_voltage_vdc: 10.8,
  form_factor: "BULLET",
  poe_standard: "802.3af",
  max_power_watts: 6.5,
  capacity_tb: 2,
  usable_capacity_gb: 1862,
  surveillance_grade: true,
  output_voltage_vdc: 12.8,
  max_current_amps: 10,
  poe_ports: 8,
  uplink_ports: 2,
  total_poe_budget_watts: 92,
  supports_extend_250m: true,
  cable_type: "UTP_CAT5E",
  roll_length_meters: 305,
  dc_resistance_ohm_per_meter: 0.0938,
  is_pure_copper: true,
  sub_type: "JUNCTION_BOX_VBOX",
  units_per_package: 1,
  requires_serial_number: true,
  distributor_warranty_months: 12,
};

function getDefaultSpecsForCategory(
  category: CatalogCategory
): CatalogSpecsState {
  switch (category) {
    case "DVR":
      return {
        ...BASE_SPECS_DEFAULTS,
        requires_serial_number: true,
        distributor_warranty_months: 12,
      };
    case "CAMERA_ANALOG":
      return {
        ...BASE_SPECS_DEFAULTS,
        ir_range_meters: 20,
        ir_current_draw_ma: 350,
        requires_serial_number: true,
        distributor_warranty_months: 12,
      };
    case "CAMERA_IP":
      return {
        ...BASE_SPECS_DEFAULTS,
        ir_range_meters: 30,
        ir_current_draw_ma: 450,
        max_power_watts: 6.5,
        requires_serial_number: true,
        distributor_warranty_months: 12,
      };
    case "HDD":
      return {
        ...BASE_SPECS_DEFAULTS,
        capacity_tb: 2,
        usable_capacity_gb: 1862,
        requires_serial_number: true,
        distributor_warranty_months: 36,
      };
    case "POWER_SUPPLY":
      return {
        ...BASE_SPECS_DEFAULTS,
        requires_serial_number: false,
        distributor_warranty_months: 12,
      };
    case "POE_SWITCH":
      return {
        ...BASE_SPECS_DEFAULTS,
        requires_serial_number: true,
        distributor_warranty_months: 12,
      };
    case "CABLE":
      return {
        ...BASE_SPECS_DEFAULTS,
        requires_serial_number: false,
      };
    case "BALUN":
      return {
        ...BASE_SPECS_DEFAULTS,
        sub_type: "PASSIVE_BALUN_PAIR",
        requires_serial_number: false,
      };
    case "CONNECTOR":
      return {
        ...BASE_SPECS_DEFAULTS,
        sub_type: "CONNECTOR_BNC_MALE",
        requires_serial_number: false,
      };
    case "ACCESSORY":
      return {
        ...BASE_SPECS_DEFAULTS,
        sub_type: "JUNCTION_BOX_VBOX",
        requires_serial_number: false,
      };
    case "SERVICE_LABOR":
      return {
        ...BASE_SPECS_DEFAULTS,
        sub_type: "LABOR_POINT_INSTALL",
        requires_serial_number: false,
      };
  }
}

function readNum(
  raw: Readonly<Record<string, unknown>>,
  key: string,
  fallback: number
): number {
  const val = raw[key];
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function readBool(
  raw: Readonly<Record<string, unknown>>,
  key: string,
  fallback: boolean
): boolean {
  const val = raw[key];
  return typeof val === "boolean" ? val : fallback;
}

function readStr<T extends string>(
  raw: Readonly<Record<string, unknown>>,
  key: string,
  allowed: readonly T[],
  fallback: T
): T {
  const val = raw[key];
  if (typeof val === "string" && (allowed as readonly string[]).includes(val)) {
    return val as T;
  }
  return fallback;
}

function readLiteralNum<T extends number>(
  raw: Readonly<Record<string, unknown>>,
  key: string,
  allowed: readonly T[],
  fallback: T
): T {
  const val = raw[key];
  if (typeof val === "number" && (allowed as readonly number[]).includes(val)) {
    return val as T;
  }
  return fallback;
}

function mergeSpecsWithDefaults(
  category: CatalogCategory,
  raw: Readonly<Record<string, unknown>>
): CatalogSpecsState {
  const defaults = getDefaultSpecsForCategory(category);
  const rawCodecs = raw.supported_codecs;
  const codecs: CodecOption[] = Array.isArray(rawCodecs)
    ? rawCodecs.filter(
        (c): c is CodecOption =>
          c === "H.264" || c === "H.265" || c === "H.265+"
      )
    : [...defaults.supported_codecs];

  return {
    native_bnc_channels: readLiteralNum(
      raw,
      "native_bnc_channels",
      [4, 8, 16, 32],
      defaults.native_bnc_channels
    ),
    extra_ip_channels: readNum(
      raw,
      "extra_ip_channels",
      defaults.extra_ip_channels
    ),
    supports_bnc_to_ip_conversion: readBool(
      raw,
      "supports_bnc_to_ip_conversion",
      defaults.supports_bnc_to_ip_conversion
    ),
    max_sata_slots: readNum(raw, "max_sata_slots", defaults.max_sata_slots),
    max_tb_per_slot: readNum(raw, "max_tb_per_slot", defaults.max_tb_per_slot),
    max_incoming_bandwidth_mbps: readNum(
      raw,
      "max_incoming_bandwidth_mbps",
      defaults.max_incoming_bandwidth_mbps
    ),
    is_pure_nvr: readBool(raw, "is_pure_nvr", defaults.is_pure_nvr),
    supported_codecs:
      codecs.length > 0 ? codecs : ["H.264", "H.265", "H.265+"],
    resolution: readStr(
      raw,
      "resolution",
      ["720p", "1080p", "4MP", "4K"],
      defaults.resolution
    ),
    max_fps: readLiteralNum(raw, "max_fps", [15, 20, 30], defaults.max_fps),
    ir_range_meters: readNum(raw, "ir_range_meters", defaults.ir_range_meters),
    ir_current_draw_ma: readNum(
      raw,
      "ir_current_draw_ma",
      defaults.ir_current_draw_ma
    ),
    nominal_voltage_vdc: readNum(
      raw,
      "nominal_voltage_vdc",
      defaults.nominal_voltage_vdc
    ),
    min_operating_voltage_vdc: readNum(
      raw,
      "min_operating_voltage_vdc",
      defaults.min_operating_voltage_vdc
    ),
    form_factor: readStr(
      raw,
      "form_factor",
      ["BULLET", "DOME", "SPEED_DOME"],
      defaults.form_factor
    ),
    poe_standard: readStr(
      raw,
      "poe_standard",
      ["802.3af", "802.3at"],
      defaults.poe_standard
    ),
    max_power_watts: readNum(raw, "max_power_watts", defaults.max_power_watts),
    capacity_tb: readLiteralNum(
      raw,
      "capacity_tb",
      [1, 2, 4, 6, 8, 10, 12, 16],
      defaults.capacity_tb
    ),
    usable_capacity_gb: readNum(
      raw,
      "usable_capacity_gb",
      defaults.usable_capacity_gb
    ),
    surveillance_grade: readBool(
      raw,
      "surveillance_grade",
      defaults.surveillance_grade
    ),
    output_voltage_vdc: readNum(
      raw,
      "output_voltage_vdc",
      defaults.output_voltage_vdc
    ),
    max_current_amps: readLiteralNum(
      raw,
      "max_current_amps",
      [5, 10, 20, 30],
      defaults.max_current_amps
    ),
    poe_ports: readLiteralNum(
      raw,
      "poe_ports",
      [4, 8, 16, 24],
      defaults.poe_ports
    ),
    uplink_ports: readNum(raw, "uplink_ports", defaults.uplink_ports),
    total_poe_budget_watts: readNum(
      raw,
      "total_poe_budget_watts",
      defaults.total_poe_budget_watts
    ),
    supports_extend_250m: readBool(
      raw,
      "supports_extend_250m",
      defaults.supports_extend_250m
    ),
    cable_type: readStr(
      raw,
      "cable_type",
      ["UTP_CAT5E", "UTP_CAT6", "COAXIAL_BIPOLAR_4MM"],
      defaults.cable_type
    ),
    roll_length_meters: readLiteralNum(
      raw,
      "roll_length_meters",
      [100, 305],
      defaults.roll_length_meters
    ),
    dc_resistance_ohm_per_meter: readNum(
      raw,
      "dc_resistance_ohm_per_meter",
      defaults.dc_resistance_ohm_per_meter
    ),
    is_pure_copper: readBool(raw, "is_pure_copper", defaults.is_pure_copper),
    sub_type: readStr(
      raw,
      "sub_type",
      [
        "PASSIVE_BALUN_PAIR",
        "CONNECTOR_BNC_MALE",
        "CONNECTOR_P4_MALE",
        "CONNECTOR_RJ45",
        "JUNCTION_BOX_VBOX",
        "LABOR_POINT_INSTALL",
      ],
      defaults.sub_type
    ),
    units_per_package: readNum(
      raw,
      "units_per_package",
      defaults.units_per_package
    ),
    requires_serial_number: readBool(
      raw,
      "requires_serial_number",
      defaults.requires_serial_number
    ),
    distributor_warranty_months: readNum(
      raw,
      "distributor_warranty_months",
      defaults.distributor_warranty_months
    ),
  };
}

function buildSpecsPayload(
  category: CatalogCategory,
  s: CatalogSpecsState
): Record<string, unknown> {
  switch (category) {
    case "DVR":
      return {
        native_bnc_channels: s.native_bnc_channels,
        extra_ip_channels: s.extra_ip_channels,
        supports_bnc_to_ip_conversion: s.supports_bnc_to_ip_conversion,
        max_sata_slots: s.max_sata_slots,
        max_tb_per_slot: s.max_tb_per_slot,
        max_incoming_bandwidth_mbps: s.max_incoming_bandwidth_mbps,
        supported_codecs:
          s.supported_codecs.length > 0 ? [...s.supported_codecs] : ["H.265"],
        is_pure_nvr: s.is_pure_nvr,
        requires_serial_number: s.requires_serial_number,
        distributor_warranty_months: s.distributor_warranty_months,
      };
    case "CAMERA_ANALOG": {
      const formFactor: AnalogFormFactor =
        s.form_factor === "DOME" ? "DOME" : "BULLET";
      return {
        resolution: s.resolution,
        max_fps: s.max_fps,
        ir_range_meters: s.ir_range_meters,
        ir_current_draw_ma: s.ir_current_draw_ma,
        nominal_voltage_vdc: s.nominal_voltage_vdc,
        min_operating_voltage_vdc: s.min_operating_voltage_vdc,
        form_factor: formFactor,
        requires_serial_number: s.requires_serial_number,
        distributor_warranty_months: s.distributor_warranty_months,
      };
    }
    case "CAMERA_IP":
      return {
        resolution: s.resolution,
        max_fps: s.max_fps,
        supported_codecs:
          s.supported_codecs.length > 0 ? [...s.supported_codecs] : ["H.265"],
        poe_standard: s.poe_standard,
        max_power_watts: s.max_power_watts,
        ir_current_draw_ma: s.ir_current_draw_ma,
        ir_range_meters: s.ir_range_meters,
        form_factor: s.form_factor,
        requires_serial_number: s.requires_serial_number,
        distributor_warranty_months: s.distributor_warranty_months,
      };
    case "HDD":
      return {
        capacity_tb: s.capacity_tb,
        usable_capacity_gb: s.usable_capacity_gb,
        surveillance_grade: s.surveillance_grade,
        requires_serial_number: s.requires_serial_number,
        distributor_warranty_months: s.distributor_warranty_months,
      };
    case "POWER_SUPPLY":
      return {
        output_voltage_vdc: s.output_voltage_vdc,
        max_current_amps: s.max_current_amps,
        requires_serial_number: s.requires_serial_number,
        distributor_warranty_months: s.distributor_warranty_months,
      };
    case "POE_SWITCH":
      return {
        poe_ports: s.poe_ports,
        uplink_ports: s.uplink_ports,
        total_poe_budget_watts: s.total_poe_budget_watts,
        supports_extend_250m: s.supports_extend_250m,
        requires_serial_number: s.requires_serial_number,
        distributor_warranty_months: s.distributor_warranty_months,
      };
    case "CABLE":
      return {
        cable_type: s.cable_type,
        roll_length_meters: s.roll_length_meters,
        dc_resistance_ohm_per_meter: s.dc_resistance_ohm_per_meter,
        is_pure_copper: s.is_pure_copper,
        requires_serial_number: s.requires_serial_number,
      };
    case "BALUN":
    case "CONNECTOR":
    case "ACCESSORY":
    case "SERVICE_LABOR":
      return {
        sub_type: s.sub_type,
        units_per_package: s.units_per_package,
        requires_serial_number: s.requires_serial_number,
      };
  }
}

const catalogItemFormSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, "Código deve ter pelo menos 2 caracteres.")
    .max(64, "Máximo de 64 caracteres."),
  name_pt_br: z
    .string()
    .trim()
    .min(3, "Nome deve ter pelo menos 3 caracteres.")
    .max(255, "Máximo de 255 caracteres."),
  category: z.enum([
    "DVR",
    "CAMERA_ANALOG",
    "CAMERA_IP",
    "HDD",
    "POWER_SUPPLY",
    "POE_SWITCH",
    "CABLE",
    "BALUN",
    "CONNECTOR",
    "ACCESSORY",
    "SERVICE_LABOR",
  ]),
  brand: z
    .string()
    .trim()
    .min(1, "Informe a marca.")
    .max(80, "Máximo de 80 caracteres."),
  cost_price_brl: z.string().min(1, "Informe o custo."),
  sale_price_brl: z.string().min(1, "Informe o preço de venda."),
  stock_quantity: z.number().int().min(0, "Estoque não pode ser negativo."),
});

type CatalogItemFormValues = z.infer<typeof catalogItemFormSchema>;

const INPUT_CLASS =
  "h-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export function CatalogItemModal({
  open,
  onOpenChange,
  editingItem,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly editingItem: CatalogItemOwnerResponse | null;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const isEditing = editingItem !== null;

  const [specs, setSpecs] = useState<CatalogSpecsState>(() =>
    editingItem
      ? mergeSpecsWithDefaults(editingItem.category, editingItem.specs)
      : getDefaultSpecsForCategory("CAMERA_ANALOG")
  );
  const [showAdvancedSpecs, setShowAdvancedSpecs] = useState<boolean>(false);

  const form = useForm<CatalogItemFormValues>({
    resolver: zodResolver(catalogItemFormSchema),
    defaultValues: editingItem
      ? {
          sku: editingItem.sku,
          name_pt_br: editingItem.name_pt_br,
          category: editingItem.category,
          brand: editingItem.brand,
          cost_price_brl: centsToBrlInput(editingItem.cost_price_cents),
          sale_price_brl: centsToBrlInput(editingItem.sale_price_cents),
          stock_quantity: editingItem.stock_quantity,
        }
      : {
          sku: "",
          name_pt_br: "",
          category: "CAMERA_ANALOG",
          brand: "Intelbras",
          cost_price_brl: "0,00",
          sale_price_brl: "0,00",
          stock_quantity: 0,
        },
  });

  const watchedCategory = useWatch({
    control: form.control,
    name: "category",
  });
  const watchedCost = useWatch({
    control: form.control,
    name: "cost_price_brl",
  });
  const watchedSale = useWatch({
    control: form.control,
    name: "sale_price_brl",
  });

  const marginPercent = useMemo(() => {
    const cost = parseBrlInputToCents(watchedCost ?? "0,00");
    const sale = parseBrlInputToCents(watchedSale ?? "0,00");
    if (sale <= 0) return null;
    return (((sale - cost) / sale) * 100).toFixed(1);
  }, [watchedCost, watchedSale]);

  const createMutation = useMutation({
    mutationFn: catalogApi.create,
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(`Item adicionado: ${created.sku}`, {
        description: created.name_pt_br,
      });
      onOpenChange(false);
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao adicionar item ao catálogo");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      itemId,
      payload,
    }: {
      readonly itemId: string;
      readonly payload: Parameters<typeof catalogApi.update>[1];
    }) => catalogApi.update(itemId, payload),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(`Item atualizado: ${updated.sku}`, {
        description: updated.name_pt_br,
      });
      onOpenChange(false);
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao atualizar item do catálogo");
    },
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = async (values: CatalogItemFormValues): Promise<void> => {
    const costCents = parseBrlInputToCents(values.cost_price_brl);
    const saleCents = parseBrlInputToCents(values.sale_price_brl);
    const specsPayload = buildSpecsPayload(values.category, specs);

    if (editingItem) {
      if (values.stock_quantity < editingItem.reserved_quantity) {
        form.setError("stock_quantity", {
          message: `Não pode ser menor que o reservado (${editingItem.reserved_quantity} un.).`,
        });
        return;
      }
      await updateMutation.mutateAsync({
        itemId: editingItem.id,
        payload: {
          name_pt_br: values.name_pt_br.trim(),
          brand: values.brand.trim(),
          cost_price_cents: costCents,
          sale_price_cents: saleCents,
          stock_quantity: values.stock_quantity,
          specs: specsPayload,
        },
      });
      return;
    }

    await createMutation.mutateAsync({
      sku: values.sku.trim().toUpperCase(),
      name_pt_br: values.name_pt_br.trim(),
      category: values.category,
      brand: values.brand.trim(),
      cost_price_cents: costCents,
      sale_price_cents: saleCents,
      stock_quantity: values.stock_quantity,
      specs: specsPayload,
      is_active: true,
    });
  };

  const toggleCodec = (codec: CodecOption): void => {
    setSpecs((prev) => {
      const exists = prev.supported_codecs.includes(codec);
      if (exists && prev.supported_codecs.length === 1) {
        return prev;
      }
      const next = exists
        ? prev.supported_codecs.filter((c) => c !== codec)
        : [...prev.supported_codecs, codec];
      return { ...prev, supported_codecs: next };
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#111113] border border-white/[0.08] text-zinc-100 ring-0 sm:max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-zinc-50">
            {isEditing ? `Editar item · ${editingItem.sku}` : "Novo item no catálogo"}
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-400">
            {isEditing
              ? "Atualize preços, saldo físico em estoque e especificações técnicas."
              : "Cadastre um equipamento, acessório ou serviço para usar no dimensionamento e propostas."}
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
          className="space-y-5 pt-2"
        >
          {/* Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="cat-sku" className="text-xs text-zinc-300">
                Código (SKU)
              </Label>
              <Input
                id="cat-sku"
                disabled={isEditing}
                placeholder="Ex.: MHDX-1108"
                className={`${INPUT_CLASS} font-mono uppercase disabled:opacity-60`}
                {...form.register("sku")}
              />
              {form.formState.errors.sku && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.sku.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-zinc-300">Categoria</Label>
              <SimpleSelect
                value={watchedCategory}
                disabled={isEditing}
                onValueChange={(next) => {
                  const cat = next as CatalogCategory;
                  form.setValue("category", cat);
                  setSpecs(getDefaultSpecsForCategory(cat));
                }}
                className="w-full h-9 bg-[#09090B]"
                options={(
                  Object.keys(CATEGORY_LABELS_PT_BR) as CatalogCategory[]
                ).map((cat) => ({
                  value: cat,
                  label: CATEGORY_LABELS_PT_BR[cat],
                }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="cat-name" className="text-xs text-zinc-300">
                Nome do produto
              </Label>
              <Input
                id="cat-name"
                placeholder="Ex.: Câmera Bullet HDCVI Intelbras VHD 1220 B"
                className={INPUT_CLASS}
                {...form.register("name_pt_br")}
              />
              {form.formState.errors.name_pt_br && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.name_pt_br.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-brand" className="text-xs text-zinc-300">
                Marca
              </Label>
              <Input
                id="cat-brand"
                placeholder="Intelbras"
                className={INPUT_CLASS}
                {...form.register("brand")}
              />
              {form.formState.errors.brand && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.brand.message}
                </p>
              )}
            </div>
          </div>

          {/* Pricing & Stock */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="cat-cost" className="text-xs text-zinc-300">
                Custo (R$)
              </Label>
              <Input
                id="cat-cost"
                inputMode="numeric"
                className={`${INPUT_CLASS} tabular-nums`}
                value={watchedCost ?? "0,00"}
                onChange={(e) =>
                  form.setValue(
                    "cost_price_brl",
                    formatCentsInput(e.target.value)
                  )
                }
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="cat-sale" className="text-xs text-zinc-300">
                  Venda (R$)
                </Label>
                {marginPercent !== null && (
                  <span className="text-[11px] text-zinc-400 tabular-nums">
                    Margem {marginPercent}%
                  </span>
                )}
              </div>
              <Input
                id="cat-sale"
                inputMode="numeric"
                className={`${INPUT_CLASS} tabular-nums`}
                value={watchedSale ?? "0,00"}
                onChange={(e) =>
                  form.setValue(
                    "sale_price_brl",
                    formatCentsInput(e.target.value)
                  )
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cat-stock" className="text-xs text-zinc-300">
                Estoque físico (un.)
              </Label>
              <Input
                id="cat-stock"
                type="number"
                min={editingItem?.reserved_quantity ?? 0}
                className={`${INPUT_CLASS} tabular-nums`}
                {...form.register("stock_quantity", { valueAsNumber: true })}
              />
              {editingItem && editingItem.reserved_quantity > 0 && (
                <p className="text-[11px] text-amber-400">
                  {editingItem.reserved_quantity} un. reservada(s) em propostas.
                </p>
              )}
              {form.formState.errors.stock_quantity && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.stock_quantity.message}
                </p>
              )}
            </div>
          </div>

          {/* Dynamic Category Technical Specs */}
          <div className="rounded-lg border border-white/[0.08] bg-[#09090B]/60 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">
                Especificações técnicas · {CATEGORY_LABELS_PT_BR[watchedCategory]}
              </span>
              <button
                type="button"
                onClick={() => setShowAdvancedSpecs((prev) => !prev)}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <span>Especificações avançadas</span>
                {showAdvancedSpecs ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
            </div>

            {/* Category-Specific Primary Specs */}
            {watchedCategory === "DVR" && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Canais nativos</Label>
                  <SimpleSelect
                    value={String(specs.native_bnc_channels)}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        native_bnc_channels: Number(v) as 4 | 8 | 16 | 32,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[
                      { value: "4", label: "4 canais" },
                      { value: "8", label: "8 canais" },
                      { value: "16", label: "16 canais" },
                      { value: "32", label: "32 canais" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Canais IP extras</Label>
                  <Input
                    type="number"
                    min={0}
                    max={16}
                    value={specs.extra_ip_channels}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        extra_ip_channels: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Baias SATA</Label>
                  <Input
                    type="number"
                    min={1}
                    max={8}
                    value={specs.max_sata_slots}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        max_sata_slots: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Banda (Mbps)</Label>
                  <Input
                    type="number"
                    min={16}
                    max={512}
                    value={specs.max_incoming_bandwidth_mbps}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        max_incoming_bandwidth_mbps: Math.max(
                          16,
                          Number(e.target.value) || 16
                        ),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
              </div>
            )}

            {(watchedCategory === "CAMERA_ANALOG" ||
              watchedCategory === "CAMERA_IP") && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Resolução</Label>
                  <SimpleSelect
                    value={specs.resolution}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        resolution: v as ResolutionOption,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[
                      { value: "720p", label: "720p (HD)" },
                      { value: "1080p", label: "1080p (Full HD)" },
                      { value: "4MP", label: "4MP (QHD)" },
                      { value: "4K", label: "4K (UHD)" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Formato</Label>
                  <SimpleSelect
                    value={specs.form_factor}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        form_factor: v as IpFormFactor,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={
                      watchedCategory === "CAMERA_IP"
                        ? [
                            { value: "BULLET", label: "Bullet" },
                            { value: "DOME", label: "Dome" },
                            { value: "SPEED_DOME", label: "Speed Dome" },
                          ]
                        : [
                            { value: "BULLET", label: "Bullet" },
                            { value: "DOME", label: "Dome" },
                          ]
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Alcance IR (m)</Label>
                  <Input
                    type="number"
                    min={10}
                    max={100}
                    value={specs.ir_range_meters}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        ir_range_meters: Math.max(
                          10,
                          Number(e.target.value) || 20
                        ),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">
                    {watchedCategory === "CAMERA_IP"
                      ? "Consumo PoE (W)"
                      : "Corrente IR (mA)"}
                  </Label>
                  {watchedCategory === "CAMERA_IP" ? (
                    <Input
                      type="number"
                      step="0.5"
                      min={1}
                      max={30}
                      value={specs.max_power_watts}
                      onChange={(e) =>
                        setSpecs((p) => ({
                          ...p,
                          max_power_watts: Math.max(
                            1,
                            Number(e.target.value) || 6.5
                          ),
                        }))
                      }
                      className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                    />
                  ) : (
                    <Input
                      type="number"
                      min={150}
                      max={2000}
                      value={specs.ir_current_draw_ma}
                      onChange={(e) =>
                        setSpecs((p) => ({
                          ...p,
                          ir_current_draw_ma: Math.max(
                            150,
                            Number(e.target.value) || 350
                          ),
                        }))
                      }
                      className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                    />
                  )}
                </div>
              </div>
            )}

            {watchedCategory === "HDD" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Capacidade (TB)</Label>
                  <SimpleSelect
                    value={String(specs.capacity_tb)}
                    onValueChange={(v) => {
                      const tb = Number(v) as 1 | 2 | 4 | 6 | 8 | 10 | 12 | 16;
                      setSpecs((p) => ({
                        ...p,
                        capacity_tb: tb,
                        usable_capacity_gb: Math.round(tb * 931),
                      }));
                    }}
                    className="w-full h-8 bg-[#09090B]"
                    options={[1, 2, 4, 6, 8, 10, 12, 16].map((tb) => ({
                      value: String(tb),
                      label: `${tb} TB`,
                    }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Capacidade útil (GB)</Label>
                  <Input
                    type="number"
                    min={100}
                    value={specs.usable_capacity_gb}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        usable_capacity_gb: Math.max(
                          100,
                          Number(e.target.value) || 931
                        ),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
              </div>
            )}

            {watchedCategory === "POWER_SUPPLY" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Corrente máx. (A)</Label>
                  <SimpleSelect
                    value={String(specs.max_current_amps)}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        max_current_amps: Number(v) as 5 | 10 | 20 | 30,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[5, 10, 20, 30].map((a) => ({
                      value: String(a),
                      label: `${a} A`,
                    }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Tensão de saída (VDC)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    value={specs.output_voltage_vdc}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        output_voltage_vdc: Number(e.target.value) || 12.8,
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
              </div>
            )}

            {watchedCategory === "POE_SWITCH" && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Portas PoE</Label>
                  <SimpleSelect
                    value={String(specs.poe_ports)}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        poe_ports: Number(v) as 4 | 8 | 16 | 24,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[4, 8, 16, 24].map((p) => ({
                      value: String(p),
                      label: `${p} portas`,
                    }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Orçamento PoE (W)</Label>
                  <Input
                    type="number"
                    min={10}
                    max={500}
                    value={specs.total_poe_budget_watts}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        total_poe_budget_watts: Math.max(
                          10,
                          Number(e.target.value) || 92
                        ),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Portas Uplink</Label>
                  <Input
                    type="number"
                    min={1}
                    max={8}
                    value={specs.uplink_ports}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        uplink_ports: Math.max(1, Number(e.target.value) || 2),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
              </div>
            )}

            {watchedCategory === "CABLE" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Tipo de cabo</Label>
                  <SimpleSelect
                    value={specs.cable_type}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        cable_type: v as CableTypeOption,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[
                      { value: "UTP_CAT5E", label: "UTP Cat5e" },
                      { value: "UTP_CAT6", label: "UTP Cat6" },
                      { value: "COAXIAL_BIPOLAR_4MM", label: "Coaxial Bipolar 4mm" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Metragem do rolo</Label>
                  <SimpleSelect
                    value={String(specs.roll_length_meters)}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        roll_length_meters: Number(v) as 100 | 305,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[
                      { value: "100", label: "100 m" },
                      { value: "305", label: "305 m" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Resistência (Ω/m)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    min={0.01}
                    value={specs.dc_resistance_ohm_per_meter}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        dc_resistance_ohm_per_meter: Math.max(
                          0.01,
                          Number(e.target.value) || 0.0938
                        ),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
              </div>
            )}

            {(watchedCategory === "BALUN" ||
              watchedCategory === "CONNECTOR" ||
              watchedCategory === "ACCESSORY" ||
              watchedCategory === "SERVICE_LABOR") && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Subtipo técnico</Label>
                  <SimpleSelect
                    value={specs.sub_type}
                    onValueChange={(v) =>
                      setSpecs((p) => ({
                        ...p,
                        sub_type: v as AccessorySubTypeOption,
                      }))
                    }
                    className="w-full h-8 bg-[#09090B]"
                    options={[
                      { value: "PASSIVE_BALUN_PAIR", label: "Par de Balun Passivo" },
                      { value: "CONNECTOR_BNC_MALE", label: "Conector BNC Macho" },
                      { value: "CONNECTOR_P4_MALE", label: "Conector P4 Macho" },
                      { value: "CONNECTOR_RJ45", label: "Conector RJ45" },
                      { value: "JUNCTION_BOX_VBOX", label: "Caixa de Sobrepor (VBOX)" },
                      { value: "LABOR_POINT_INSTALL", label: "Mão de Obra por Ponto" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-zinc-400">Unidades por embalagem</Label>
                  <Input
                    type="number"
                    min={1}
                    value={specs.units_per_package}
                    onChange={(e) =>
                      setSpecs((p) => ({
                        ...p,
                        units_per_package: Math.max(
                          1,
                          Number(e.target.value) || 1
                        ),
                      }))
                    }
                    className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  />
                </div>
              </div>
            )}

            {/* Collapsible Advanced Specs */}
            {showAdvancedSpecs && (
              <div className="pt-3 border-t border-white/[0.06] space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={specs.requires_serial_number}
                      onChange={(e) =>
                        setSpecs((p) => ({
                          ...p,
                          requires_serial_number: e.target.checked,
                        }))
                      }
                      className="rounded border-white/20 bg-[#09090B]"
                    />
                    Exige número de série
                  </label>

                  {watchedCategory !== "CABLE" &&
                    watchedCategory !== "BALUN" &&
                    watchedCategory !== "CONNECTOR" &&
                    watchedCategory !== "ACCESSORY" &&
                    watchedCategory !== "SERVICE_LABOR" && (
                      <div className="space-y-1">
                        <Label className="text-[11px] text-zinc-400">
                          Garantia distribuidor (meses)
                        </Label>
                        <Input
                          type="number"
                          min={1}
                          value={specs.distributor_warranty_months}
                          onChange={(e) =>
                            setSpecs((p) => ({
                              ...p,
                              distributor_warranty_months: Math.max(
                                1,
                                Number(e.target.value) || 12
                              ),
                            }))
                          }
                          className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                        />
                      </div>
                    )}

                  {watchedCategory === "DVR" && (
                    <>
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={specs.is_pure_nvr}
                          onChange={(e) =>
                            setSpecs((p) => ({
                              ...p,
                              is_pure_nvr: e.target.checked,
                            }))
                          }
                          className="rounded border-white/20 bg-[#09090B]"
                        />
                        NVR IP puro
                      </label>
                      <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={specs.supports_bnc_to_ip_conversion}
                          onChange={(e) =>
                            setSpecs((p) => ({
                              ...p,
                              supports_bnc_to_ip_conversion: e.target.checked,
                            }))
                          }
                          className="rounded border-white/20 bg-[#09090B]"
                        />
                        Converte BNC em IP
                      </label>
                    </>
                  )}
                </div>

                {(watchedCategory === "DVR" || watchedCategory === "CAMERA_IP") && (
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] text-zinc-400">Codecs:</span>
                    {(["H.264", "H.265", "H.265+"] as const).map((codec) => (
                      <label
                        key={codec}
                        className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={specs.supported_codecs.includes(codec)}
                          onChange={() => toggleCodec(codec)}
                          className="rounded border-white/20 bg-[#09090B]"
                        />
                        {codec}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="-mx-6 -mb-6 mt-2 bg-[#0B0B0D] border-t border-white/[0.06] px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="h-9 border-white/[0.1] bg-transparent text-zinc-300 hover:bg-white/[0.05] hover:text-white text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isPending}
              className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
            >
              {isPending
                ? "Salvando..."
                : isEditing
                  ? "Salvar alterações"
                  : "Adicionar item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
