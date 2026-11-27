"use client";

import React, { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Pencil, Plus, Search } from "lucide-react";
import { CustomerModal } from "@/components/customers/customer-modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { quotesApi } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { CustomerResponse } from "@/types/api";

function formatAddressSummary(
  address: Readonly<Record<string, unknown>>
): string {
  const street = typeof address.street === "string" ? address.street : "";
  const number = typeof address.number === "string" ? address.number : "";
  const city = typeof address.city === "string" ? address.city : "";
  const state = typeof address.state === "string" ? address.state : "";

  const streetPart = [street, number].filter(Boolean).join(", ");
  const cityPart = [city, state].filter(Boolean).join(" / ");
  const full = [streetPart, cityPart].filter(Boolean).join(" · ");
  return full || "—";
}

export default function CustomersPage(): React.JSX.Element {
  const { user } = useAuth();
  const isOwner = user?.role === "OWNER";

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [editingCustomer, setEditingCustomer] =
    useState<CustomerResponse | null>(null);

  const customersQuery = useInfiniteQuery({
    queryKey: ["customers", "page"],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      quotesApi.listCustomersPage({ limit: 25, cursor: pageParam }),
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.nextCursor : undefined,
    enabled: Boolean(user),
  });

  const allCustomers =
    customersQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = allCustomers.filter((customer) => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return true;
    const city =
      typeof customer.address_json.city === "string"
        ? customer.address_json.city.toLowerCase()
        : "";
    return (
      customer.name.toLowerCase().includes(term) ||
      customer.document_cpf_cnpj.toLowerCase().includes(term) ||
      customer.email.toLowerCase().includes(term) ||
      customer.phone_whatsapp.toLowerCase().includes(term) ||
      city.includes(term)
    );
  });

  const openCreateModal = (): void => {
    setEditingCustomer(null);
    setModalOpen(true);
  };

  const openEditModal = (customer: CustomerResponse): void => {
    setEditingCustomer(customer);
    setModalOpen(true);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">
            Clientes
          </h1>
          <p className="text-sm text-zinc-400">
            Base de clientes, contatos e endereços para propostas e visitas técnicas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-zinc-500 tabular-nums">
            {filtered.length} cliente(s)
          </span>
          {isOwner && (
            <Button
              type="button"
              size="sm"
              onClick={openCreateModal}
              className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium gap-1.5 text-xs"
            >
              <Plus className="size-3.5" />
              Novo cliente
            </Button>
          )}
        </div>
      </div>

      {/* Search & Table */}
      <section className="rounded-xl border border-white/[0.08] bg-[#111113] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="size-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, CPF/CNPJ, cidade ou e-mail..."
              className="h-9 pl-9 bg-[#09090B] border-white/[0.1] text-xs text-zinc-100 placeholder:text-zinc-600 focus-visible:border-zinc-400 focus-visible:ring-0"
            />
          </div>
        </div>

        {customersQuery.isLoading ? (
          <div className="p-5">
            <Skeleton className="h-64 w-full bg-zinc-800" />
          </div>
        ) : allCustomers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-200">
              Nenhum cliente cadastrado
            </p>
            <p className="text-xs text-zinc-500">
              {isOwner
                ? "Cadastre seu primeiro cliente para agilizar a criação de propostas."
                : "Os clientes cadastrados pelo proprietário aparecerão aqui."}
            </p>
            {isOwner && (
              <div className="pt-1">
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreateModal}
                  className="h-9 bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs gap-1.5"
                >
                  <Plus className="size-3.5" />
                  Novo cliente
                </Button>
              </div>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-zinc-500">
            Nenhum cliente encontrado para a busca aplicada.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-white/[0.06] hover:bg-transparent">
                  <TableHead className="text-xs font-medium text-zinc-400 h-10 px-5">
                    Cliente
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    CPF / CNPJ
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    WhatsApp
                  </TableHead>
                  <TableHead className="text-xs font-medium text-zinc-400 h-10">
                    Endereço
                  </TableHead>
                  {isOwner && (
                    <TableHead className="text-xs font-medium text-zinc-400 h-10 text-right pr-5 w-20">
                      Ações
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((customer) => (
                  <TableRow
                    key={customer.id}
                    className="border-b border-white/[0.05] hover:bg-white/[0.02]"
                  >
                    <TableCell className="px-5">
                      <div className="text-xs font-medium text-zinc-100">
                        {customer.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        {customer.email}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-zinc-300 tabular-nums">
                      {customer.document_cpf_cnpj}
                    </TableCell>
                    <TableCell className="text-xs text-zinc-300 tabular-nums">
                      {customer.phone_whatsapp}
                    </TableCell>
                    <TableCell className="text-xs text-zinc-400 max-w-xs truncate">
                      {formatAddressSummary(customer.address_json)}
                    </TableCell>
                    {isOwner && (
                      <TableCell className="text-right pr-5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditModal(customer)}
                          className="h-7 px-2.5 text-xs text-zinc-300 hover:bg-white/[0.06] hover:text-white gap-1.5"
                        >
                          <Pencil className="size-3.5" />
                          Editar
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <LoadMoreFooter
          hasNextPage={customersQuery.hasNextPage}
          isFetchingNextPage={customersQuery.isFetchingNextPage}
          onLoadMore={() => void customersQuery.fetchNextPage()}
          loadedCount={allCustomers.length}
          itemLabel="cliente(s)"
        />
      </section>

      {isOwner && (
        <CustomerModal
          key={editingCustomer?.id ?? (modalOpen ? "new-open" : "new-closed")}
          open={modalOpen}
          onOpenChange={setModalOpen}
          editingCustomer={editingCustomer}
        />
      )}
    </div>
  );
}
