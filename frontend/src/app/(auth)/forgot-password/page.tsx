"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, MailCheck } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authApi, toastProblemError } from "@/lib/api-client";
import { sanitizeSlugInput } from "@/lib/input-masks";

const forgotSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .max(254, "E-mail muito longo."),
  organization_slug: z.string().max(80).optional(),
});

type ForgotFormValues = z.infer<typeof forgotSchema>;

const INPUT_CLASS =
  "h-10 bg-[#09090B] border-white/[0.1] text-sm text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export default function ForgotPasswordPage(): React.JSX.Element {
  const [showOrgSlug, setShowOrgSlug] = useState<boolean>(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  const form = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotSchema),
    defaultValues: {
      email: "",
      organization_slug: "",
    },
  });

  const slugField = form.register("organization_slug");

  const onSubmit = async (values: ForgotFormValues): Promise<void> => {
    try {
      const res = await authApi.forgotPassword({
        email: values.email.trim(),
        organization_slug: values.organization_slug?.trim() || null,
      });
      setSubmittedMessage(res.message);
    } catch (err) {
      toastProblemError(err, "Não foi possível enviar a solicitação");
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
            Recuperação de acesso à sua conta.
          </p>
        </header>

        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 sm:p-7">
          {submittedMessage ? (
            <div className="space-y-4">
              <div className="size-9 rounded-lg border border-white/[0.1] bg-[#09090B] flex items-center justify-center text-zinc-200">
                <MailCheck className="size-4" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-base font-semibold text-zinc-100">
                  Verifique seu e-mail
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {submittedMessage}
                </p>
              </div>
              <Link href="/login" className="block pt-1">
                <Button
                  type="button"
                  className="w-full h-10 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-sm"
                >
                  Voltar para o login
                </Button>
              </Link>
            </div>
          ) : (
            <form
              noValidate
              onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
              className="space-y-4"
            >
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-zinc-100">
                  Esqueci minha senha
                </h1>
                <p className="text-xs text-zinc-400">
                  Informe seu e-mail para receber o link de redefinição.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="fp-email" className="text-xs text-zinc-300">
                    E-mail
                  </Label>
                  <button
                    type="button"
                    onClick={() => setShowOrgSlug((prev) => !prev)}
                    className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
                  >
                    {showOrgSlug
                      ? "Ocultar organização"
                      : "Informar organização"}
                  </button>
                </div>
                <Input
                  id="fp-email"
                  type="email"
                  autoComplete="email"
                  placeholder="voce@empresa.com.br"
                  className={INPUT_CLASS}
                  {...form.register("email")}
                />
                {form.formState.errors.email && (
                  <p className="text-xs text-red-400">
                    {form.formState.errors.email.message}
                  </p>
                )}
              </div>

              {showOrgSlug && (
                <div className="space-y-1.5">
                  <Label htmlFor="fp-slug" className="text-xs text-zinc-300">
                    Identificador da empresa
                  </Label>
                  <Input
                    id="fp-slug"
                    type="text"
                    placeholder="minha-empresa"
                    className={INPUT_CLASS}
                    {...slugField}
                    onChange={(e) => {
                      form.setValue(
                        "organization_slug",
                        sanitizeSlugInput(e.target.value),
                        { shouldValidate: form.formState.isSubmitted }
                      );
                    }}
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={form.formState.isSubmitting}
                className="w-full h-10 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-sm"
              >
                {form.formState.isSubmitting
                  ? "Enviando..."
                  : "Enviar link de redefinição"}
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
          )}
        </section>
      </div>
    </div>
  );
}
