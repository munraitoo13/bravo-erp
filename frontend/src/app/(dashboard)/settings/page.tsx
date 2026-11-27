"use client";

import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { TeamMemberModal } from "@/components/settings/team-member-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authApi, tenantsApi, toastProblemError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS_PT_BR } from "@/lib/formatters";

const changePasswordSchema = z
  .object({
    current_password: z
      .string()
      .min(1, "Informe sua senha atual.")
      .max(128, "Máximo de 128 caracteres."),
    new_password: z
      .string()
      .min(10, "A nova senha deve ter pelo menos 10 caracteres.")
      .max(128, "Máximo de 128 caracteres."),
    confirm_password: z.string().min(1, "Confirme a nova senha."),
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: "As senhas não coincidem.",
    path: ["confirm_password"],
  });

type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

const INPUT_CLASS =
  "h-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0";

export default function SettingsPage(): React.JSX.Element {
  const queryClient = useQueryClient();
  const { user, organization } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [memberModalOpen, setMemberModalOpen] = useState<boolean>(false);

  const teamQuery = useInfiniteQuery({
    queryKey: ["team-users", "page"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      tenantsApi.listUsersPage({ limit: 25, cursor: pageParam }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: Boolean(user && isOwner),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({
      userId,
      isActive,
    }: {
      readonly userId: string;
      readonly isActive: boolean;
    }) => tenantsApi.updateUserStatus(userId, { is_active: isActive }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ["team-users"] });
      toast.success(
        updated.is_active
          ? `Acesso reativado: ${updated.full_name}`
          : `Acesso desativado: ${updated.full_name}`
      );
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao alterar status do usuário");
    },
  });

  const passwordForm = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      current_password: "",
      new_password: "",
      confirm_password: "",
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: authApi.changePassword,
    onSuccess: () => {
      passwordForm.reset();
      toast.success("Senha alterada com sucesso.");
    },
    onError: (err) => {
      toastProblemError(err, "Não foi possível alterar a senha");
    },
  });

  const onChangePasswordSubmit = async (
    values: ChangePasswordValues
  ): Promise<void> => {
    await changePasswordMutation.mutateAsync({
      current_password: values.current_password,
      new_password: values.new_password,
    });
  };

  const teamMembers = teamQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const activeCount = teamMembers.filter((m) => m.is_active).length;
  const maxUsers = organization?.max_users ?? 10;
  const quotaReached = activeCount >= maxUsers;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
          Configurações
        </h1>
        <p className="text-sm text-zinc-400">
          Gerencie os acessos da equipe, dados da empresa e sua senha.
        </p>
      </div>

      <Tabs defaultValue={isOwner ? "team" : "account"} className="space-y-6">
        <TabsList className="bg-[#111113] border border-white/[0.08]">
          {isOwner && (
            <TabsTrigger value="team" className="text-xs">
              Equipe
            </TabsTrigger>
          )}
          <TabsTrigger value="account" className="text-xs">
            Minha conta
          </TabsTrigger>
        </TabsList>

        {isOwner && (
          <TabsContent value="team" className="space-y-4">
            <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
              <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-sm font-medium text-zinc-100">
                    Membros da organização
                  </h2>
                  <p className="text-xs text-zinc-500 tabular-nums">
                    {activeCount} / {maxUsers} usuário(s) ativo(s) na licença
                  </p>
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={quotaReached}
                  onClick={() => setMemberModalOpen(true)}
                  className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 text-xs disabled:opacity-50"
                >
                  <Plus className="size-3.5" />
                  {quotaReached ? "Limite de usuários atingido" : "Adicionar membro"}
                </Button>
              </div>

              {teamQuery.isLoading ? (
                <div className="p-5">
                  <Skeleton className="h-44 w-full bg-zinc-800" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-b border-white/[0.06] hover:bg-transparent">
                        <TableHead className="text-xs font-medium text-zinc-400 h-10 px-5">
                          Nome
                        </TableHead>
                        <TableHead className="text-xs font-medium text-zinc-400 h-10">
                          E-mail
                        </TableHead>
                        <TableHead className="text-xs font-medium text-zinc-400 h-10">
                          Perfil
                        </TableHead>
                        <TableHead className="text-xs font-medium text-zinc-400 h-10">
                          Status
                        </TableHead>
                        <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right pr-5">
                          Ação
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {teamMembers.map((member) => {
                        const isSelf = member.id === user?.id;
                        return (
                          <TableRow
                            key={member.id}
                            className={`border-b border-white/[0.05] hover:bg-white/[0.02] ${
                              member.is_active ? "" : "opacity-55"
                            }`}
                          >
                            <TableCell className="px-5 text-xs font-medium text-zinc-100">
                              {member.full_name}
                              {isSelf && (
                                <span className="ml-2 text-[10px] text-zinc-500">
                                  (você)
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-zinc-400">
                              {member.email}
                            </TableCell>
                            <TableCell className="text-xs text-zinc-300">
                              {ROLE_LABELS_PT_BR[member.role]}
                            </TableCell>
                            <TableCell className="text-xs">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className={`size-1.5 rounded-full ${
                                    member.is_active
                                      ? "bg-emerald-400"
                                      : "bg-zinc-500"
                                  }`}
                                />
                                <span
                                  className={
                                    member.is_active
                                      ? "text-zinc-200"
                                      : "text-zinc-500"
                                  }
                                >
                                  {member.is_active ? "Ativo" : "Inativo"}
                                </span>
                              </span>
                            </TableCell>
                            <TableCell className="text-right pr-5">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={
                                  isSelf || toggleStatusMutation.isPending
                                }
                                onClick={() =>
                                  toggleStatusMutation.mutate({
                                    userId: member.id,
                                    isActive: !member.is_active,
                                  })
                                }
                                className="h-7 px-2.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white disabled:opacity-40"
                              >
                                {member.is_active ? "Desativar" : "Reativar"}
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}

              <LoadMoreFooter
                hasNextPage={teamQuery.hasNextPage}
                isFetchingNextPage={teamQuery.isFetchingNextPage}
                onLoadMore={() => void teamQuery.fetchNextPage()}
                loadedCount={teamMembers.length}
                itemLabel="membro(s)"
              />
            </section>
          </TabsContent>
        )}

        <TabsContent value="account" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Profile & Organization Card */}
          <section className="rounded-xl border border-white/[0.08] bg-[#111113] p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-sm font-medium text-zinc-100">
                Dados da conta
              </h2>
              <p className="text-xs text-zinc-500">
                Informações do usuário conectado e da empresa atual.
              </p>
            </div>

            <dl className="divide-y divide-white/[0.06] text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Nome</dt>
                <dd className="text-zinc-100 font-medium text-right">
                  {user?.full_name ?? "—"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">E-mail</dt>
                <dd className="text-zinc-200 text-right">
                  {user?.email ?? "—"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Perfil</dt>
                <dd className="text-zinc-200 text-right">
                  {user ? ROLE_LABELS_PT_BR[user.role] : "—"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Empresa</dt>
                <dd className="text-zinc-100 font-medium text-right">
                  {organization?.name ?? "—"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">Identificador</dt>
                <dd className="font-mono text-zinc-300 text-right">
                  {organization?.slug ?? "—"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-zinc-500">CNPJ / CPF</dt>
                <dd className="font-mono text-zinc-300 text-right tabular-nums">
                  {organization?.document_cnpj ?? "—"}
                </dd>
              </div>
            </dl>
          </section>

          {/* Change Password Card */}
          <section className="rounded-xl border border-white/[0.08] bg-[#111113] p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-sm font-medium text-zinc-100">
                Alterar senha
              </h2>
              <p className="text-xs text-zinc-500">
                Ao atualizar a senha, sessões antigas são revogadas
                automaticamente.
              </p>
            </div>

            <form
              noValidate
              onSubmit={(e) =>
                void passwordForm.handleSubmit(onChangePasswordSubmit)(e)
              }
              className="space-y-3.5"
            >
              <div className="space-y-1.5">
                <Label htmlFor="cp-current" className="text-xs text-zinc-300">
                  Senha atual
                </Label>
                <Input
                  id="cp-current"
                  type="password"
                  autoComplete="current-password"
                  className={INPUT_CLASS}
                  {...passwordForm.register("current_password")}
                />
                {passwordForm.formState.errors.current_password && (
                  <p className="text-xs text-red-400">
                    {passwordForm.formState.errors.current_password.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cp-new" className="text-xs text-zinc-300">
                  Nova senha
                </Label>
                <Input
                  id="cp-new"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Mínimo de 10 caracteres"
                  className={INPUT_CLASS}
                  {...passwordForm.register("new_password")}
                />
                {passwordForm.formState.errors.new_password && (
                  <p className="text-xs text-red-400">
                    {passwordForm.formState.errors.new_password.message}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cp-confirm" className="text-xs text-zinc-300">
                  Confirmar nova senha
                </Label>
                <Input
                  id="cp-confirm"
                  type="password"
                  autoComplete="new-password"
                  className={INPUT_CLASS}
                  {...passwordForm.register("confirm_password")}
                />
                {passwordForm.formState.errors.confirm_password && (
                  <p className="text-xs text-red-400">
                    {passwordForm.formState.errors.confirm_password.message}
                  </p>
                )}
              </div>

              <div className="pt-1">
                <Button
                  type="submit"
                  disabled={changePasswordMutation.isPending}
                  className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs"
                >
                  {changePasswordMutation.isPending
                    ? "Atualizando..."
                    : "Atualizar senha"}
                </Button>
              </div>
            </form>
          </section>
        </TabsContent>
      </Tabs>

      {isOwner && (
        <TeamMemberModal
          key={memberModalOpen ? "tm-open" : "tm-closed"}
          open={memberModalOpen}
          onOpenChange={setMemberModalOpen}
        />
      )}
    </div>
  );
}
