"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Calculator,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  RotateCcw,
  Settings,
  Shield,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAuth } from "@/lib/auth-context";
import { ROLE_LABELS_PT_BR } from "@/lib/formatters";

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/dashboard", label: "Painel", icon: LayoutDashboard },
  { href: "/sizing", label: "Dimensionamento", icon: Calculator },
  { href: "/quotes", label: "Propostas", icon: FileText },
  { href: "/customers", label: "Clientes", icon: Users },
  { href: "/work-orders", label: "Ordens de Serviço", icon: ClipboardList },
  { href: "/vault", label: "Garantias", icon: ShieldCheck },
  { href: "/catalog", label: "Catálogo", icon: Package },
  { href: "/settings", label: "Configurações", icon: Settings },
];

export function DashboardShell({
  children,
}: {
  readonly children: React.ReactNode;
}): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    organization,
    demoModeEnabled,
    isLoading,
    isSwitchingDemo,
    loginWithDemoPersona,
    resetDemoData,
    logout,
  } = useAuth();

  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [demoOpen, setDemoOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-400 flex items-center justify-center">
        <span className="text-xs tracking-wide">Carregando sessão...</span>
      </div>
    );
  }

  const currentRole = user.role;
  const isDemoOrg = Boolean(organization?.is_demo);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B0B0D] text-zinc-100">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center gap-3 border-b border-white/[0.06] shrink-0">
        <Link
          href="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-3 min-w-0 flex-1"
        >
          <div className="size-7 shrink-0 rounded-md border border-white/[0.12] bg-zinc-900 flex items-center justify-center text-zinc-100">
            <Shield className="size-3.5" />
          </div>
          <div className="min-w-0 flex-1 leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-zinc-50">
              Bravo
            </span>
            <span className="block text-[11px] text-zinc-500 truncate">
              {organization?.name ?? "Carregando..."}
            </span>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                isActive
                  ? "bg-white/[0.07] text-zinc-50"
                  : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03]"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Quiet Demo Switcher (Dev + Demo Org Only) */}
      {demoModeEnabled && isDemoOrg && (
        <div className="px-3 pb-2">
          <div className="rounded-lg border border-white/[0.07] bg-[#111113]">
            <button
              type="button"
              onClick={() => setDemoOpen((prev) => !prev)}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <span>Modo demonstração</span>
              {demoOpen ? (
                <ChevronDown className="size-3.5 shrink-0" />
              ) : (
                <ChevronUp className="size-3.5 shrink-0" />
              )}
            </button>

            {demoOpen && (
              <div className="px-2 pb-2 pt-1 border-t border-white/[0.06] space-y-1">
                <button
                  type="button"
                  disabled={isSwitchingDemo}
                  onClick={() =>
                    void loginWithDemoPersona("OWNER", { redirect: false })
                  }
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                    currentRole === "OWNER"
                      ? "bg-white/[0.08] text-zinc-50 font-medium"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03]"
                  }`}
                >
                  Proprietário
                </button>
                <button
                  type="button"
                  disabled={isSwitchingDemo}
                  onClick={() =>
                    void loginWithDemoPersona("TECHNICIAN", { redirect: false })
                  }
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                    currentRole === "TECHNICIAN"
                      ? "bg-white/[0.08] text-zinc-50 font-medium"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03]"
                  }`}
                >
                  Técnico de campo
                </button>
                <button
                  type="button"
                  disabled={isSwitchingDemo}
                  onClick={() =>
                    void loginWithDemoPersona("PUBLIC_CLIENT", { redirect: true })
                  }
                  className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03] transition-colors"
                >
                  Proposta pública
                </button>
                <button
                  type="button"
                  disabled={isSwitchingDemo}
                  onClick={() => void resetDemoData()}
                  className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors"
                >
                  <RotateCcw
                    className={`size-3 shrink-0 ${isSwitchingDemo ? "animate-spin" : ""}`}
                  />
                  <span>Restaurar dados</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Account Footer */}
      <div className="p-3 border-t border-white/[0.06] shrink-0">
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-zinc-200 truncate">
              {user?.full_name ?? "Carregando..."}
            </p>
            <p className="text-[11px] text-zinc-500 truncate">
              {user ? ROLE_LABELS_PT_BR[user.role] : "Sessão"}
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Sair"
            aria-label="Sair"
            className="size-8 shrink-0 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] transition-colors"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#09090B] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 border-r border-white/[0.08] sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Top Bar */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 border-b border-white/[0.08] bg-[#09090B]/95 backdrop-blur flex items-center justify-between gap-3">
        <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div className="size-7 shrink-0 rounded-md border border-white/[0.12] bg-zinc-900 flex items-center justify-center text-zinc-100">
            <Shield className="size-3.5" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-50 truncate">
            Bravo
          </span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Abrir menu"
          className="size-9 shrink-0 rounded-lg border border-white/[0.08] bg-[#111113] flex items-center justify-center text-zinc-300 hover:text-white"
        >
          <Menu className="size-4" />
        </button>
      </header>

      {/* Mobile Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="left"
          className="w-64 p-0 bg-[#0B0B0D] border-r border-white/[0.08]"
        >
          <SheetTitle className="sr-only">Menu de navegação</SheetTitle>
          {sidebarContent}
        </SheetContent>
      </Sheet>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        <main className="max-w-6xl w-full mx-auto px-5 sm:px-8 lg:px-10 py-8 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
