"use client";

import React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, RefreshCw } from "lucide-react";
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
import { tenantsApi, toastProblemError } from "@/lib/api-client";

const teamMemberSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Informe o nome completo.")
    .max(160, "Máximo de 160 caracteres."),
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .max(254, "E-mail muito longo."),
  role: z.enum(["TECHNICIAN", "OWNER"]),
  password: z
    .string()
    .min(10, "A senha inicial deve ter pelo menos 10 caracteres.")
    .max(128, "Máximo de 128 caracteres."),
});

type TeamMemberFormValues = z.infer<typeof teamMemberSchema>;

function generateStrongPassword(): string {
  const charset =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) {
    out += charset.charAt(byte % charset.length);
  }
  return out;
}

const INPUT_CLASS =
  "h-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export function TeamMemberModal({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): React.JSX.Element {
  const queryClient = useQueryClient();

  const form = useForm<TeamMemberFormValues>({
    resolver: zodResolver(teamMemberSchema),
    defaultValues: {
      full_name: "",
      email: "",
      role: "TECHNICIAN",
      password: "",
    },
  });

  const watchedRole = useWatch({ control: form.control, name: "role" });
  const watchedPassword = useWatch({ control: form.control, name: "password" });

  const createMutation = useMutation({
    mutationFn: tenantsApi.createUser,
    onSuccess: async (created) => {
      await queryClient.invalidateQueries({ queryKey: ["team-users"] });
      toast.success(`Membro adicionado: ${created.full_name}`, {
        description: created.email,
      });
      onOpenChange(false);
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao adicionar membro");
    },
  });

  const onSubmit = async (values: TeamMemberFormValues): Promise<void> => {
    await createMutation.mutateAsync({
      full_name: values.full_name.trim(),
      email: values.email.trim(),
      role: values.role,
      password: values.password,
    });
  };

  const handleGeneratePassword = (): void => {
    const generated = generateStrongPassword();
    form.setValue("password", generated, { shouldValidate: true });
  };

  const handleCopyPassword = async (): Promise<void> => {
    const value = watchedPassword ?? "";
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Senha copiada para a área de transferência.");
    } catch {
      toast.error("Não foi possível copiar automaticamente.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#111113] border border-white/[0.08] text-zinc-100 ring-0 sm:max-w-md p-6">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-zinc-50">
            Adicionar membro da equipe
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-400">
            Crie um acesso para técnico de campo ou outro proprietário da empresa.
          </DialogDescription>
        </DialogHeader>

        <form
          noValidate
          onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
          className="space-y-4 pt-2"
        >
          <div className="space-y-1.5">
            <Label htmlFor="tm-name" className="text-xs text-zinc-300">
              Nome completo
            </Label>
            <Input
              id="tm-name"
              placeholder="Ex.: Rafael Oliveira"
              className={INPUT_CLASS}
              {...form.register("full_name")}
            />
            {form.formState.errors.full_name && (
              <p className="text-xs text-red-400">
                {form.formState.errors.full_name.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="tm-email" className="text-xs text-zinc-300">
              E-mail de acesso
            </Label>
            <Input
              id="tm-email"
              type="email"
              placeholder="tecnico@empresa.com.br"
              className={INPUT_CLASS}
              {...form.register("email")}
            />
            {form.formState.errors.email && (
              <p className="text-xs text-red-400">
                {form.formState.errors.email.message}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-zinc-300">Perfil de acesso</Label>
            <SimpleSelect
              value={watchedRole}
              onValueChange={(v) =>
                form.setValue("role", v as "TECHNICIAN" | "OWNER")
              }
              className="w-full h-9 bg-[#09090B]"
              options={[
                { value: "TECHNICIAN", label: "Técnico de campo" },
                { value: "OWNER", label: "Proprietário (acesso total)" },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="tm-password" className="text-xs text-zinc-300">
                Senha inicial
              </Label>
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <RefreshCw className="size-3" />
                Gerar senha
              </button>
            </div>
            <div className="flex gap-2">
              <Input
                id="tm-password"
                type="text"
                placeholder="Mínimo de 10 caracteres"
                className={`${INPUT_CLASS} font-mono`}
                {...form.register("password")}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!watchedPassword}
                onClick={() => void handleCopyPassword()}
                title="Copiar senha"
                className="h-9 px-3 border-white/[0.1] bg-[#09090B] text-zinc-300 hover:bg-white/[0.05] hover:text-white shrink-0"
              >
                <Copy className="size-3.5" />
              </Button>
            </div>
            <p className="text-[11px] text-zinc-500">
              Compartilhe esta senha com o colaborador; ele poderá alterá-la em
              Configurações → Minha conta.
            </p>
            {form.formState.errors.password && (
              <p className="text-xs text-red-400">
                {form.formState.errors.password.message}
              </p>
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
              disabled={createMutation.isPending}
              className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
            >
              {createMutation.isPending ? "Criando..." : "Adicionar membro"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
