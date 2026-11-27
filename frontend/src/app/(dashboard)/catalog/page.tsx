"use client";

import React, { useState } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Download,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { CatalogItemModal } from "@/components/catalog/catalog-item-modal";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { LoadMoreFooter } from "@/components/ui/load-more-footer";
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
import { catalogApi, toastProblemError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { CATEGORY_LABELS_PT_BR, formatCentsToBrl } from "@/lib/formatters";
import {
  type CatalogCategory,
  type CatalogItemOwnerResponse,
  isCatalogOwnerItem,
} from "@/types/api";

export default function CatalogPage(): React.JSX.Element {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [showInactive, setShowInactive] = useState<boolean>(false);
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] =
    useState<CatalogItemOwnerResponse | null>(null);

  const catalogQuery = useInfiniteQuery({
    queryKey: ["catalog", "page", selectedCategory, showInactive],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      catalogApi.listPage({
        category:
          selectedCategory === "ALL"
            ? undefined
            : (selectedCategory as CatalogCategory),
        activeOnly: !showInactive,
        limit: 25,
        cursor: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: Boolean(user),
  });

  const adjustStockMutation = useMutation({
    mutationFn: ({
      itemId,
      nextStock,
    }: {
      readonly itemId: string;
      readonly nextStock: number;
    }) => catalogApi.update(itemId, { stock_quantity: nextStock }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(`Estoque atualizado: ${updated.sku}`, {
        description: `Saldo físico: ${updated.stock_quantity} un. · Disponível: ${updated.available_quantity} un.`,
      });
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao atualizar estoque");
    },
  });

  const deleteCatalogMutation = useMutation({
    mutationFn: (itemId: string) => catalogApi.delete(itemId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success("Item desativado do catálogo.");
    },
    onError: (err) => {
      toastProblemError(err, "Não foi possível desativar o item");
    },
  });

  const reactivateCatalogMutation = useMutation({
    mutationFn: (itemId: string) =>
      catalogApi.update(itemId, { is_active: true }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success(`Item reativado: ${updated.sku}`);
    },
    onError: (err) => {
      toastProblemError(err, "Não foi possível reativar o item");
    },
  });

  const importStarterMutation = useMutation({
    mutationFn: () => catalogApi.importStarter(),
    onSuccess: async (summary) => {
      await queryClient.invalidateQueries({ queryKey: ["catalog"] });
      toast.success("Catálogo base importado", {
        description: `${summary.imported_count} item(ns) adicionado(s) com estoque 0 (${summary.skipped_count} já existente(s)).`,
      });
    },
    onError: (err) => {
      toastProblemError(err, "Erro ao importar catálogo base");
    },
  });

  const allItems = catalogQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const items = allItems.filter((item) => {
    const term = searchTerm.trim().toLowerCase();
    return (
      !term ||
      item.sku.toLowerCase().includes(term) ||
      item.name_pt_br.toLowerCase().includes(term) ||
      item.brand.toLowerCase().includes(term)
    );
  });

  const openCreateModal = (): void => {
    setEditingItem(null);
    setModalOpen(true);
  };

  const openEditModal = (item: CatalogItemOwnerResponse): void => {
    setEditingItem(item);
    setModalOpen(true);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Catálogo
          </h1>
          <p className="text-sm text-zinc-400">
            Equipamentos homologados, saldos em estoque e preços por categoria.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs text-zinc-500 tabular-nums mr-1">
            {items.length} item(ns) exibido(s)
          </span>
          {isOwner && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={importStarterMutation.isPending}
                onClick={() => importStarterMutation.mutate()}
                className="h-9 border-white/[0.1] bg-[#111113] text-zinc-200 hover:bg-white/[0.05] hover:text-white gap-1.5 text-xs"
              >
                <Download className="size-3.5" />
                {importStarterMutation.isPending
                  ? "Importando..."
                  : "Importar catálogo base"}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={openCreateModal}
                className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 text-xs"
              >
                <Plus className="size-3.5" />
                Novo item
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Filter & Table Container */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
            <Search className="size-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código, nome ou marca..."
              className="h-9 pl-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="rounded border-white/20 bg-[#09090B]"
              />
              Mostrar inativos
            </label>

            <SimpleSelect
              value={selectedCategory}
              onValueChange={setSelectedCategory}
              className="w-52 h-9 bg-[#09090B]"
              options={[
                { value: "ALL", label: "Todas as categorias" },
                ...(
                  Object.keys(CATEGORY_LABELS_PT_BR) as CatalogCategory[]
                ).map((cat) => ({
                  value: cat,
                  label: CATEGORY_LABELS_PT_BR[cat],
                })),
              ]}
            />
          </div>
        </div>

        {catalogQuery.isLoading ? (
          <div className="p-5">
            <Skeleton className="h-64 w-full bg-zinc-800" />
          </div>
        ) : allItems.length === 0 && isOwner ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-200">
              Seu catálogo ainda está vazio
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Cadastre um equipamento manualmente ou importe o catálogo base
              homologado (Intelbras, WD Purple e acessórios com estoque zerado).
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={importStarterMutation.isPending}
                onClick={() => importStarterMutation.mutate()}
                className="h-9 border-white/[0.1] bg-[#09090B] text-zinc-200 hover:bg-white/[0.05] text-xs gap-1.5"
              >
                <Download className="size-3.5" />
                Importar catálogo base
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={openCreateModal}
                className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs gap-1.5"
              >
                <Plus className="size-3.5" />
                Novo item
              </Button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            Nenhum equipamento encontrado para o filtro aplicado.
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
                    Produto
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Categoria
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-center">
                    Físico
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-center">
                    Reservado
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-center">
                    Disponível
                  </TableHead>
                  {isOwner && (
                    <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right">
                      Custo
                    </TableHead>
                  )}
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right pr-5">
                    Venda
                  </TableHead>
                  {isOwner && (
                    <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right w-14 pr-5">
                      Ações
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow
                    key={item.id}
                    className={`border-b border-white/[0.05] hover:bg-white/[0.02] ${
                      item.is_active ? "" : "opacity-55"
                    }`}
                  >
                    <TableCell className="font-mono text-xs text-zinc-300 px-5">
                      {item.sku}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-zinc-100">
                          {item.name_pt_br}
                        </span>
                        {!item.is_active && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded border border-white/[0.1] text-zinc-400">
                            Inativo
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {item.brand}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-zinc-400">
                      {CATEGORY_LABELS_PT_BR[item.category]}
                    </TableCell>
                    <TableCell className="text-center text-xs text-zinc-300 tabular-nums">
                      {item.stock_quantity}
                    </TableCell>
                    <TableCell className="text-center text-xs tabular-nums">
                      {item.reserved_quantity > 0 ? (
                        <span className="text-amber-400 font-medium">
                          {item.reserved_quantity}
                        </span>
                      ) : (
                        <span className="text-zinc-600">0</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center text-xs tabular-nums">
                      <span
                        className={
                          item.available_quantity > 0
                            ? "text-zinc-200 font-medium"
                            : "text-red-400 font-medium"
                        }
                      >
                        {item.available_quantity} un.
                      </span>
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-right text-xs text-zinc-500 tabular-nums">
                        {isCatalogOwnerItem(item)
                          ? formatCentsToBrl(item.cost_price_cents)
                          : "—"}
                      </TableCell>
                    )}
                    <TableCell className="text-right text-xs font-medium text-zinc-100 tabular-nums pr-5">
                      {formatCentsToBrl(item.sale_price_cents)}
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-right pr-5">
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            aria-label="Ações do item"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 data-[popup-open]:bg-white/[0.08] data-[popup-open]:text-zinc-100 transition-colors outline-none"
                          >
                            <MoreHorizontal className="size-4" />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-52 border border-white/[0.08] bg-[#111113] p-1 text-zinc-200 shadow-none ring-0"
                          >
                            {isCatalogOwnerItem(item) && (
                              <DropdownMenuItem
                                onClick={() => openEditModal(item)}
                                className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                              >
                                <Pencil className="size-3.5 text-zinc-400" />
                                Editar item
                              </DropdownMenuItem>
                            )}
                            {item.is_active && (
                              <DropdownMenuItem
                                disabled={adjustStockMutation.isPending}
                                onClick={() =>
                                  adjustStockMutation.mutate({
                                    itemId: item.id,
                                    nextStock: item.stock_quantity + 5,
                                  })
                                }
                                className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                              >
                                <Plus className="size-3.5 text-zinc-400" />
                                Adicionar 5 un. ao estoque
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuSeparator className="bg-white/[0.06]" />
                            {item.is_active ? (
                              <DropdownMenuItem
                                variant="destructive"
                                disabled={deleteCatalogMutation.isPending}
                                onClick={() =>
                                  deleteCatalogMutation.mutate(item.id)
                                }
                                className="text-xs text-red-400 focus:bg-red-500/10 focus:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                                Desativar item
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                disabled={reactivateCatalogMutation.isPending}
                                onClick={() =>
                                  reactivateCatalogMutation.mutate(item.id)
                                }
                                className="text-xs text-zinc-200 focus:bg-white/[0.06] focus:text-white cursor-pointer"
                              >
                                <RotateCcw className="size-3.5 text-zinc-400" />
                                Reativar item
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <LoadMoreFooter
          hasNextPage={catalogQuery.hasNextPage}
          isFetchingNextPage={catalogQuery.isFetchingNextPage}
          onLoadMore={() => void catalogQuery.fetchNextPage()}
          loadedCount={allItems.length}
          itemLabel="item(ns)"
        />
      </section>

      {isOwner && (
        <CatalogItemModal
          key={editingItem?.id ?? (modalOpen ? "new-open" : "new-closed")}
          open={modalOpen}
          onOpenChange={setModalOpen}
          editingItem={editingItem}
        />
      )}
    </div>
  );
}
