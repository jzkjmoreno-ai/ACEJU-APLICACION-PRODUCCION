import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ClipboardList, Factory, RotateCcw, Settings, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import logo from "@/assets/aceitunas-juanfra-logo.svg.asset.json";
import { Button } from "@/components/ui/button";
import { isDemo, resetDemoData } from "@/services";

const navLink =
  "flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
const navActive = "bg-sidebar-accent text-sidebar-accent-foreground shadow-[inset_3px_0_0_var(--brine)]";

function Nav() {
  return (
    <>
      <Link to="/" className={navLink} activeProps={{ className: navActive }} activeOptions={{ exact: true }}>
        <Factory className="size-5 shrink-0" />
        Producción contra stock
      </Link>
      <Link to="/ordenes" className={navLink} activeProps={{ className: navActive }}>
        <ClipboardList className="size-5 shrink-0" />
        Consulta de órdenes
      </Link>
      <Link to="/configuracion" className={navLink} activeProps={{ className: navActive }}>
        <Settings className="size-5 shrink-0" />
        Configuración SAP
      </Link>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const reset = () => {
    resetDemoData();
    void queryClient.invalidateQueries();
    toast.success("Datos de demostración restablecidos");
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex print:hidden!">
        <div className="px-6 pb-6 pt-7">
          <img src={logo.url} alt="Aceitunas Juanfra" width={298} height={78} className="h-12 w-auto" />
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.18em] text-sidebar-foreground/60">
            Producción
          </p>
        </div>
        <nav className="flex flex-col gap-1 px-3">
          <Nav />
        </nav>
        {isDemo && (
          <div className="mt-auto border-t border-sidebar-border p-4 text-xs leading-relaxed text-sidebar-foreground/70">
            Prototipo con datos de demostración. Nada de lo que hagas aquí llega a SAP Business One.
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="bg-sidebar px-4 pb-2 pt-4 text-sidebar-foreground md:hidden print:hidden!">
          <img src={logo.url} alt="Aceitunas Juanfra" width={298} height={78} className="h-9 w-auto" />
          <nav className="mt-3 grid grid-cols-2 gap-1">
            <Nav />
          </nav>
        </div>
        <header className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2 border-b border-border bg-card px-4 py-3 md:px-8 print:hidden!">
          {isDemo && (
            <span className="mr-auto rounded-full bg-brine/25 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-foreground">
              Datos de demostración
            </span>
          )}
          {isDemo && (
            <Button variant="ghost" size="sm" onClick={reset}>
              <RotateCcw className="size-4" />
              Restablecer demo
            </Button>
          )}
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="size-2.5 rounded-full bg-status-released" aria-hidden />
            {isDemo ? "Conexión SAP simulada" : "Conectado a SAP"}
          </span>
          <span className="flex items-center gap-2 text-sm font-medium">
            <UserRound className="size-4 text-muted-foreground" />
            Operario demo
          </span>
        </header>
        <main className="flex-1 px-4 py-6 md:px-8 md:py-8 print:p-0">{children}</main>
      </div>
    </div>
  );
}
