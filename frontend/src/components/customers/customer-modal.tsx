"use client";

import React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { quotesApi, toastProblemError } from "@/lib/api-client";
import {
  formatBrPhone,
  formatCpfCnpj,
  isValidBrPhone,
  isValidCpfOrCnpj,
} from "@/lib/input-masks";
import type { CustomerResponse } from "@/types/api";

const customerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome ou razão social.")
    .max(200, "Máximo de 200 caracteres."),
  document_cpf_cnpj: z
    .string()
    .refine(
      isValidCpfOrCnpj,
      "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido."
    ),
  phone_whatsapp: z
    .string()
    .refine(isValidBrPhone, "Informe um telefone/WhatsApp com DDD."),
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .max(254, "E-mail muito longo."),
  street: z.string().trim().max(160).optional(),
  number: z.string().trim().max(30).optional(),
  neighborhood: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(2).optional(),
  zip: z.string().trim().max(12).optional(),
});

type CustomerFormValues = z.infer<typeof customerSchema>;

function readAddressField(
  address: Readonly<Record<string, unknown>> | undefined,
  key: string
): string {
  if (!address) return "";
  const val = address[key];
  return typeof val === "string" ? val : "";
}

function buildAddressJson(values: CustomerFormValues): Record<string, string> {
  const result: Record<string, string> = {};
  const entries: readonly [string, string | undefined][] = [
    ["street", values.street],
    ["number", values.number],
    ["neighborhood", values.neighborhood],
    ["city", values.city],
    ["state", values.state ? values.state.toUpperCase() : undefined],
    ["zip", values.zip],
  ];
  for (const [k, v] of entries) {
    const trimmed = v?.trim();
    if (trimmed) {
      result[k] = trimmed;
    }
  }
  return result;
}

const INPUT_CLASS =
  "h-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export function CustomerModal({
  open,
  onOpenChange,
  editingCustomer,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly editingCustomer: CustomerResponse | null;
}): React.JSX.Element {
  const queryClient = useQueryClient();
  const isEditing = editingCustomer !== null;

  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: editingCustomer
      ? {
          name: editingCustomer.name,
          document_cpf_cnpj: formatCpfCnpj(editingCustomer.document_cpf_cnpj),
          phone_whatsapp: formatBrPhone(editingCustomer.phone_whatsapp),
          email: editingCustomer.email,
          street: readAddressField(editingCustomer.address_json, "street"),
          number: readAddressField(editingCustomer.address_json, "number"),
          neighborhood: readAddressField(
            editingCustomer.address_json,
            "neighborhood"
          ),
          city: readAddressField(editingCustomer.address_json, "city"),
          state: readAddressField(editingCustomer.address_json, "state"),
          zip: readAddressField(editingCustomer.address_json, "zip"),
        }
      : {
          name: "",
          document_cpf_cnpj: "",
          phone_whatsapp: "",
          email: "",
          street: "",
          number: "",
          neighborhood: "",
          city: "",
          state: "",
          zip: "",
        },
  });

  const createMutation = useMutation({
    mutationFn: quotesApi.createCustomer,
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      toast.success(`Cliente cadastrado: ${created.name}`);
      onOpenChange(false);
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao cadastrar cliente");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      customerId,
      payload,
    }: {
      readonly customerId: string;
      readonly payload: Parameters<typeof quotesApi.updateCustomer>[1];
    }) => quotesApi.updateCustomer(customerId, payload),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ["customers"] });
      toast.success(`Cliente atualizado: ${updated.name}`);
      onOpenChange(false);
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao atualizar cliente");
    },
  });

  const isPending = createMutation.isPending || updateMutation.isPending;

  const onSubmit = async (values: CustomerFormValues): Promise<void> => {
    const payload = {
      name: values.name.trim(),
      document_cpf_cnpj: values.document_cpf_cnpj.trim(),
      phone_whatsapp: values.phone_whatsapp.trim(),
      email: values.email.trim(),
      address_json: buildAddressJson(values),
    };

    if (editingCustomer) {
      await updateMutation.mutateAsync({
        customerId: editingCustomer.id,
        payload,
      });
      return;
    }

    await createMutation.mutateAsync(payload);
  };

  const docField = form.register("document_cpf_cnpj");
  const phoneField = form.register("phone_whatsapp");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#111113] border border-white/[0.08] text-zinc-100 ring-0 sm:max-w-xl max-h-[90vh] overflow-y-auto p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-zinc-50">
            {isEditing ? "Editar cliente" : "Novo cliente"}
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-400">
            {isEditing
              ? "Atualize os dados cadastrais e o endereço de instalação."
              : "Cadastre um cliente para vincular propostas comerciais e ordens de serviço."}
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
          className="space-y-4 pt-2"
        >
          <div className="space-y-1.5">
            <Label htmlFor="cust-name" className="text-xs text-zinc-300">
              Nome ou razão social
            </Label>
            <Input
              id="cust-name"
              placeholder="Ex.: Condomínio Residencial Jardins"
              className={INPUT_CLASS}
              {...form.register("name")}
            />
            {form.formState.errors.name && (
              <p className="text-xs text-red-400">
                {form.formState.errors.name.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="cust-doc" className="text-xs text-zinc-300">
                CPF ou CNPJ
              </Label>
              <Input
                id="cust-doc"
                inputMode="numeric"
                maxLength={18}
                placeholder="000.000.000-00 ou 00.000.000/0001-00"
                className={`${INPUT_CLASS} tabular-nums`}
                {...docField}
                onChange={(e) => {
                  form.setValue(
                    "document_cpf_cnpj",
                    formatCpfCnpj(e.target.value),
                    { shouldValidate: form.formState.isSubmitted }
                  );
                }}
              />
              {form.formState.errors.document_cpf_cnpj && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.document_cpf_cnpj.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cust-phone" className="text-xs text-zinc-300">
                WhatsApp / Telefone
              </Label>
              <Input
                id="cust-phone"
                inputMode="tel"
                maxLength={15}
                placeholder="(11) 99999-9999"
                className={`${INPUT_CLASS} tabular-nums`}
                {...phoneField}
                onChange={(e) => {
                  form.setValue(
                    "phone_whatsapp",
                    formatBrPhone(e.target.value),
                    { shouldValidate: form.formState.isSubmitted }
                  );
                }}
              />
              {form.formState.errors.phone_whatsapp && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.phone_whatsapp.message}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cust-email" className="text-xs text-zinc-300">
              E-mail
            </Label>
            <Input
              id="cust-email"
              type="email"
              placeholder="contato@cliente.com.br"
              className={INPUT_CLASS}
              {...form.register("email")}
            />
            {form.formState.errors.email && (
              <p className="text-xs text-red-400">
                {form.formState.errors.email.message}
              </p>
            )}
          </div>

          {/* Optional Structured Address */}
          <div className="rounded-lg border border-white/[0.08] bg-[#09090B]/60 p-4 space-y-3">
            <span className="text-xs font-medium text-zinc-300 block">
              Endereço (opcional)
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3 space-y-1">
                <Label className="text-[11px] text-zinc-400">Logradouro</Label>
                <Input
                  placeholder="Rua / Avenida"
                  className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  {...form.register("street")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-zinc-400">Número</Label>
                <Input
                  placeholder="120"
                  className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  {...form.register("number")}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] text-zinc-400">Bairro</Label>
                <Input
                  placeholder="Centro"
                  className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  {...form.register("neighborhood")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-zinc-400">Cidade</Label>
                <Input
                  placeholder="São Paulo"
                  className="h-8 bg-[#09090B] border-white/[0.1] text-xs"
                  {...form.register("city")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-zinc-400">UF</Label>
                <Input
                  maxLength={2}
                  placeholder="SP"
                  className="h-8 bg-[#09090B] border-white/[0.1] text-xs uppercase"
                  {...form.register("state")}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-zinc-400">CEP</Label>
                <Input
                  maxLength={10}
                  placeholder="01001-000"
                  className="h-8 bg-[#09090B] border-white/[0.1] text-xs tabular-nums"
                  {...form.register("zip")}
                />
              </div>
            </div>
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
                  : "Cadastrar cliente"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
