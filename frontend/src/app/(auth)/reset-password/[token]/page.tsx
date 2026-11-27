"use client";

import React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authApi, toastProblemError } from "@/lib/api-client";

const resetSchema = z
  .object({
    new_password: z
      .string()
      .min(10, "A nova senha deve ter pelo menos 10 caracteres.")
      .max(128, "Máximo de 128 caracteres."),
    confirm_password: z.string().min(1, "Confirme sua nova senha."),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "As senhas não coincidem.",
    path: ["confirm_password"],
  });

type ResetFormValues = z.infer<typeof resetSchema>;

const INPUT_CLASS =
  "h-10 bg-[#09090B] border-white/[0.1] text-sm text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export default function ResetPasswordPage(): React.JSX.Element {
  const router = useRouter();
  const params = useParams<{ token?: string }>();
  const rawToken = typeof params.token === "string" ? params.token : "";

  const form = useForm<ResetFormValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      new_password: "",
      confirm_password: "",
    },
  });

  const onSubmit = async (values: ResetFormValues): Promise<void> => {
    try {
      await authApi.resetPassword({
        token: rawToken,
        new_password: values.new_password,
      });
      toast.success("Senha redefinida com sucesso!", {
        description: "Faça login utilizando sua nova senha.",
      });
      router.push("/login");
    } catch (err) {
      toastProblemError(err, "Não foi possível redefinir a senha");
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-[420px] mx-auto space-y-6">
        <header className="space-y-1.5">
          <div className="text-xl font-semibold tracking-tight text-zinc-50">
            Bravo
          </div>
          <p className="text-sm text-zinc-400">
            Defina uma nova senha de acesso.
          </p>
        </header>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 sm:p-7">
          <form
            noValidate
            onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
            className="space-y-4"
          >
            <div className="space-y-1">
              <h1 className="text-base font-semibold text-zinc-100">
                Redefinir senha
              </h1>
              <p className="text-xs text-zinc-400">
                Escolha uma senha forte com pelo menos 10 caracteres.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rp-new" className="text-xs text-zinc-300">
                Nova senha
              </Label>
              <Input
                id="rp-new"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo de 10 caracteres"
                className={INPUT_CLASS}
                {...form.register("new_password")}
              />
              {form.formState.errors.new_password && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.new_password.message}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rp-confirm" className="text-xs text-zinc-300">
                Confirmar nova senha
              </Label>
              <Input
                id="rp-confirm"
                type="password"
                autoComplete="new-password"
                className={INPUT_CLASS}
                {...form.register("confirm_password")}
              />
              {form.formState.errors.confirm_password && (
                <p className="text-xs text-red-400">
                  {form.formState.errors.confirm_password.message}
                </p>
              )}
            </div>

            <Button
              type="submit"
              disabled={form.formState.isSubmitting || !rawToken}
              className="w-full h-10 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-sm"
            >
              {form.formState.isSubmitting
                ? "Salvando..."
                : "Salvar nova senha"}
            </Button>

            <div className="pt-1 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                <ArrowLeft className="size-3.5" />
                Voltar para o login
              </Link>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
