import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@/components/ui/skeleton";
import { allOrdersQuery } from "@/services/queries";
import { productionSummary } from "@/services/rules";

import { ProductionCalendar, type CalendarProps } from "./production-calendar";

function Kpi({ value, label, hint }: { value: number; label: string; hint: string }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <p className="font-display text-5xl font-extrabold tabular-nums tracking-tight">{value}</p>
      <p className="mt-2 font-semibold">{label}</p>
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

export function ProductionOverview(calendar: CalendarProps) {
  const orders = useQuery(allOrdersQuery());

  if (orders.isPending) {
    return (
      <div className="mt-8 grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (orders.isError) {
    return (
      <p className="mt-8 rounded-lg border border-dashed border-border px-6 py-8 text-center text-sm text-muted-foreground">
        No se ha podido cargar el resumen de fabricación.
      </p>
    );
  }

  const summary = productionSummary(orders.data);

  return (
    <>
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Kpi
          value={summary.released}
          label="Órdenes liberadas"
          hint="Total de órdenes de fabricación en curso."
        />
        <Kpi
          value={summary.pendingClose}
          label="Pendientes de cierre"
          hint="Liberadas con cantidad real notificada y sin cerrar."
        />
      </div>

      <ProductionCalendar orders={orders.data} {...calendar} />
    </>
  );
}
