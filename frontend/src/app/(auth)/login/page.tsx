"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth-context";
import {
  formatCpfCnpj,
  isValidCpfOrCnpj,
  sanitizeSlugInput,
} from "@/lib/input-masks";
import type { UserRole } from "@/types/api";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .max(254, "E-mail muito longo."),
  password: z
    .string()
    .min(1, "Informe sua senha.")
    .max(128, "Máximo de 128 caracteres."),
  organization_slug: z.string().max(80).optional(),
});

const registerSchema = z
  .object({
    organization_name: z
      .string()
      .trim()
      .min(2, "Informe o nome da empresa.")
      .max(160, "Máximo de 160 caracteres."),
    organization_slug: z
      .string()
      .trim()
      .min(3, "Mínimo de 3 caracteres.")
      .max(80, "Máximo de 80 caracteres.")
      .regex(
        /^[a-z0-9][a-z0-9-]{2,79}$/,
        "Use apenas letras minúsculas, números e hífen."
      ),
    document_cnpj: z
      .string()
      .refine(
        isValidCpfOrCnpj,
        "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido."
      ),
    owner_full_name: z
      .string()
      .trim()
      .min(2, "Informe seu nome completo.")
      .max(160, "Máximo de 160 caracteres."),
    owner_email: z
      .string()
      .trim()
      .email("Informe um e-mail válido.")
      .max(254, "E-mail muito longo."),
    owner_password: z
      .string()
      .min(10, "A senha deve ter pelo menos 10 caracteres.")
      .max(128, "Máximo de 128 caracteres."),
    confirm_password: z.string().min(1, "Confirme sua senha."),
  })
  .refine((data) => data.owner_password === data.confirm_password, {
    message: "As senhas não coincidem.",
    path: ["confirm_password"],
  });

type LoginFormValues = z.infer<typeof loginSchema>;
type RegisterFormValues = z.infer<typeof registerSchema>;

function toSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const DEMO_OPTIONS: readonly {
  readonly persona: UserRole;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    persona: "OWNER",
    label: "Proprietário",
    hint: "Dimensionamento, orçamentos, estoque e margens",
  },
  {
    persona: "TECHNICIAN",
    label: "Técnico de campo",
    hint: "Ordens de serviço, checklist e números de série",
  },
  {
    persona: "PUBLIC_CLIENT",
    label: "Proposta pública",
    hint: "Visualização e aprovação pelo cliente final",
  },
];

const INPUT_CLASS =
  "h-10 bg-[#09090B] border-white/[0.1] text-sm text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export default function LoginPage(): React.JSX.Element {
  const {
    demoModeEnabled,
    loginWithCredentials,
    registerTenant,
    loginWithDemoPersona,
    resetDemoData,
    isSwitchingDemo,
  } = useAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [showOrgSlug, setShowOrgSlug] = useState<boolean>(false);
  const [slugEditedManually, setSlugEditedManually] = useState<boolean>(false);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      organization_slug: "",
    },
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      organization_name: "",
      organization_slug: "",
      document_cnpj: "",
      owner_full_name: "",
      owner_email: "",
      owner_password: "",
      confirm_password: "",
    },
  });

  const onLoginSubmit = async (values: LoginFormValues): Promise<void> => {
    await loginWithCredentials({
      email: values.email,
      password: values.password,
      organization_slug: values.organization_slug?.trim() || null,
    });
  };

  const onRegisterSubmit = async (
    values: RegisterFormValues
  ): Promise<void> => {
    await registerTenant({
      organization_name: values.organization_name.trim(),
      organization_slug: values.organization_slug.trim().toLowerCase(),
      document_cnpj: values.document_cnpj.trim(),
      owner_full_name: values.owner_full_name.trim(),
      owner_email: values.owner_email.trim(),
      owner_password: values.owner_password,
    });
  };

  const orgNameField = registerForm.register("organization_name");
  const orgSlugField = registerForm.register("organization_slug");
  const documentCnpjField = registerForm.register("document_cnpj");
  const loginSlugField = loginForm.register("organization_slug");

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col justify-between px-4 py-10 sm:py-14">
      <div className="w-full max-w-[420px] mx-auto my-auto">
        {/* Brand Header */}
        <header className="mb-8 space-y-1.5">
          <div className="text-xl font-semibold tracking-tight text-zinc-50">
            Bravo
          </div>
          <p className="text-sm text-zinc-400">
            Gestão técnica e comercial para operações de segurança eletrônica.
          </p>
        </header>

        {/* Auth Card */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 sm:p-7">
          {/* Segmented Switch */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#09090B] p-1 border border-white/[0.06] mb-6">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`h-8 rounded-md text-xs font-medium transition-colors ${
                mode === "login"
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`h-8 rounded-md text-xs font-medium transition-colors ${
                mode === "register"
                  ? "bg-zinc-800 text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Criar conta
            </button>
          </div>

          {mode === "login" ? (
            <form
              noValidate
              onSubmit={(e) => void loginForm.handleSubmit(onLoginSubmit)(e)}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs text-zinc-300">
                  E-mail
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="voce@empresa.com.br"
                  className={INPUT_CLASS}
                  {...loginForm.register("email")}
                />
                {loginForm.formState.errors.email && (
                  <p className="text-xs text-red-400">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password" className="text-xs text-zinc-300">
                    Senha
                  </Label>
                  <button
                    type="button"
                    onClick={() => setShowOrgSlug((prev) => !prev)}
                    className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
                  >
                    {showOrgSlug ? "Ocultar organização" : "Informar organização"}
                  </button>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  maxLength={128}
                  placeholder="••••••••••••"
                  className={INPUT_CLASS}
                  {...loginForm.register("password")}
                />
                {loginForm.formState.errors.password && (
                  <p className="text-xs text-red-400">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              {showOrgSlug && (
                <div className="space-y-1.5">
                  <Label
                    htmlFor="organization_slug"
                    className="text-xs text-zinc-300"
                  >
                    Identificador da empresa
                  </Label>
                  <Input
                    id="organization_slug"
                    type="text"
                    maxLength={80}
                    placeholder="minha-empresa"
                    className={INPUT_CLASS}
                    {...loginSlugField}
                    onChange={(e) => {
                      const cleaned = sanitizeSlugInput(e.target.value);
                      loginForm.setValue("organization_slug", cleaned, {
                        shouldValidate: loginForm.formState.isSubmitted,
                      });
                    }}
                  />
                </div>
              )}

              <Button
                type="submit"
                disabled={loginForm.formState.isSubmitting || isSwitchingDemo}
                className="w-full h-10 mt-2 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-sm"
              >
                {loginForm.formState.isSubmitting ? "Entrando..." : "Entrar"}
              </Button>

              <div className="pt-1 text-center">
                <Link
                  href="/forgot-password"
                  className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  Esqueci minha senha
                </Link>
              </div>
            </form>
          ) : (
            <form
              noValidate
              onSubmit={(e) =>
                void registerForm.handleSubmit(onRegisterSubmit)(e)
              }
              className="space-y-3.5"
            >
              <div className="space-y-1.5">
                <Label
                  htmlFor="organization_name"
                  className="text-xs text-zinc-300"
                >
                  Nome da empresa
                </Label>
                <Input
                  id="organization_name"
                  type="text"
                  maxLength={160}
                  placeholder="Alpha Segurança Eletrônica Ltda"
                  className={INPUT_CLASS}
                  {...orgNameField}
                  onChange={(e) => {
                    void orgNameField.onChange(e);
                    if (!slugEditedManually) {
                      registerForm.setValue(
                        "organization_slug",
                        toSlug(e.target.value),
                        { shouldValidate: false }
                      );
                    }
                  }}
                />
                {registerForm.formState.errors.organization_name && (
                  <p className="text-xs text-red-400">
                    {registerForm.formState.errors.organization_name.message}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="reg_slug"
                    className="text-xs text-zinc-300"
                  >
                    Identificador
                  </Label>
                  <Input
                    id="reg_slug"
                    type="text"
                    maxLength={80}
                    placeholder="alpha-seguranca"
                    className={INPUT_CLASS}
                    {...orgSlugField}
                    onChange={(e) => {
                      setSlugEditedManually(true);
                      const cleaned = sanitizeSlugInput(e.target.value);
                      registerForm.setValue("organization_slug", cleaned, {
                        shouldValidate: registerForm.formState.isSubmitted,
                      });
                    }}
                  />
                  {registerForm.formState.errors.organization_slug && (
                    <p className="text-xs text-red-400">
                      {registerForm.formState.errors.organization_slug.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="document_cnpj"
                    className="text-xs text-zinc-300"
                  >
                    CPF ou CNPJ
                  </Label>
                  <Input
                    id="document_cnpj"
                    type="text"
                    inputMode="numeric"
                    maxLength={18}
                    placeholder="000.000.000-00 ou 00.000.000/0001-00"
                    className={INPUT_CLASS}
                    {...documentCnpjField}
                    onChange={(e) => {
                      const formatted = formatCpfCnpj(e.target.value);
                      registerForm.setValue("document_cnpj", formatted, {
                        shouldValidate: registerForm.formState.isSubmitted,
                      });
                    }}
                  />
                  {registerForm.formState.errors.document_cnpj && (
                    <p className="text-xs text-red-400">
                      {registerForm.formState.errors.document_cnpj.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="owner_full_name"
                  className="text-xs text-zinc-300"
                >
                  Seu nome
                </Label>
                <Input
                  id="owner_full_name"
                  type="text"
                  maxLength={160}
                  placeholder="Nome completo"
                  className={INPUT_CLASS}
                  {...registerForm.register("owner_full_name")}
                />
                {registerForm.formState.errors.owner_full_name && (
                  <p className="text-xs text-red-400">
                    {registerForm.formState.errors.owner_full_name.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="owner_email" className="text-xs text-zinc-300">
                  E-mail
                </Label>
                <Input
                  id="owner_email"
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  placeholder="voce@empresa.com.br"
                  className={INPUT_CLASS}
                  {...registerForm.register("owner_email")}
                />
                {registerForm.formState.errors.owner_email && (
                  <p className="text-xs text-red-400">
                    {registerForm.formState.errors.owner_email.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="owner_password"
                  className="text-xs text-zinc-300"
                >
                  Senha
                </Label>
                <Input
                  id="owner_password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  placeholder="Mínimo de 10 caracteres"
                  className={INPUT_CLASS}
                  {...registerForm.register("owner_password")}
                />
                {registerForm.formState.errors.owner_password && (
                  <p className="text-xs text-red-400">
                    {registerForm.formState.errors.owner_password.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="confirm_password"
                  className="text-xs text-zinc-300"
                >
                  Confirmar senha
                </Label>
                <Input
                  id="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  placeholder="Repita sua senha"
                  className={INPUT_CLASS}
                  {...registerForm.register("confirm_password")}
                />
                {registerForm.formState.errors.confirm_password && (
                  <p className="text-xs text-red-400">
                    {registerForm.formState.errors.confirm_password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                disabled={
                  registerForm.formState.isSubmitting || isSwitchingDemo
                }
                className="w-full h-10 mt-2 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-sm"
              >
                {registerForm.formState.isSubmitting
                  ? "Criando conta..."
                  : "Criar conta"}
              </Button>
            </form>
          )}
        </section>

        {/* Quiet Demo Access */}
        {demoModeEnabled && (
          <section className="mt-8 space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-medium text-zinc-500">
                Acesso de demonstração
              </span>
              <button
                type="button"
                disabled={isSwitchingDemo}
                onClick={() => void resetDemoData()}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors disabled:opacity-50"
              >
                <RotateCcw
                  className={`size-3 ${isSwitchingDemo ? "animate-spin" : ""}`}
                />
                Restaurar dados
              </button>
            </div>

            <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#111113]/60 overflow-hidden">
              {DEMO_OPTIONS.map((option) => (
                <button
                  key={option.persona}
                  type="button"
                  disabled={isSwitchingDemo}
                  onClick={() => void loginWithDemoPersona(option.persona)}
                  className="group w-full flex items-center justify-between px-4 py-3 text-left hover:bg-white/[0.03] transition-colors disabled:opacity-50"
                >
                  <div>
                    <div className="text-sm font-medium text-zinc-200 group-hover:text-white transition-colors">
                      {option.label}
                    </div>
                    <div className="text-xs text-zinc-500">{option.hint}</div>
                  </div>
                  <ArrowRight className="size-4 text-zinc-600 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-all shrink-0" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
