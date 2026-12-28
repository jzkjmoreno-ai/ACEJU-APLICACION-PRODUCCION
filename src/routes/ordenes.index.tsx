import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { useState, type FormEvent } from "react";

import { EmptyState, StatusBadge } from "@/components/production/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtDate, fmtQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ordersQuery } from "@/services/queries";
import type { ProductionOrder } from "@/services/types";

const textKeys = [
  "of",
  "articulo",
  "descripcion",
  "planificada",
  "fabricada",
  "desde",
  "hasta",
  "lote",
  "orden",
  "dir",
] as const;
type OrdersSearch = Partial<Record<(typeof textKeys)[number], string>> & { pagina?: number };

function validateSearch(raw: Record<string, unknown>): OrdersSearch {
  const out: OrdersSearch = {};
  for (const key of textKeys) {
    const value = raw[key];
    if (typeof value === "string" && value !== "") out[key] = value;
    else if (typeof value === "number") out[key] = String(value);
  }
  const page = raw["pagina"];
  if (typeof page === "number" && Number.isInteger(page)) out.pagina = page;
  return out;
}

export const Route = createFileRoute("/ordenes/")({
  validateSearch,
  head: () => ({
    meta: [
      { title: "Consulta de órdenes de fabricación · Aceitunas Juanfra" },
      {
        name: "description",
        content: "Busca órdenes de fabricación por número de orden, artículo, cantidades, fecha y lote fabricado.",
      },
      { property: "og:title", content: "Consulta de órdenes de fabricación · Aceitunas Juanfra" },
      {
        property: "og:description",
        content: "Busca órdenes de fabricación por número de orden, artículo, cantidades, fecha y lote fabricado.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: OrdersPage,
});

const PAGE_SIZE = 8;

const sorters: Record<string, (o: ProductionOrder) => string | number> = {
  of: (o) => o.docNum,
  articulo: (o) => o.itemCode,
  planificada: (o) => o.plannedQty,
  fabricada: (o) => o.producedQty,
  fecha: (o) => o.orderDate,
  estado: (o) => o.status,
};

const emptyFilters = {
  of: "",
  articulo: "",
  descripcion: "",
  planificada: "",
  fabricada: "",
  desde: "",
  hasta: "",
  lote: "",
};

function OrdersPage() {
  const raw = Route.useSearch();
  const search = {
    of: raw.of ?? "",
    articulo: raw.articulo ?? "",
    descripcion: raw.descripcion ?? "",
    planificada: raw.planificada ?? "",
    fabricada: raw.fabricada ?? "",
    desde: raw.desde ?? "",
    hasta: raw.hasta ?? "",
    lote: raw.lote ?? "",
    orden: raw.orden ?? "fecha",
    dir: raw.dir ?? "desc",
    pagina: raw.pagina ?? 1,
  };
  const navigate = Route.useNavigate();
  const [draft, setDraft] = useState({
    of: search.of,
    articulo: search.articulo,
    descripcion: search.descripcion,
    planificada: search.planificada,
    fabricada: search.fabricada,
    desde: search.desde,
    hasta: search.hasta,
    lote: search.lote,
  });

  const orders = useQuery(
    ordersQuery({
      docNum: search.of,
      itemCode: search.articulo,
      itemName: search.descripcion,
      plannedQty: search.planificada,
      producedQty: search.fabricada,
      dateFrom: search.desde,
      dateTo: search.hasta,
      batch: search.lote,
    }),
  );

  const apply = (event: FormEvent) => {
    event.preventDefault();
    void navigate({ to: ".", search: (prev) => ({ ...prev, ...draft, pagina: 1 }) });
  };
  const clear = () => {
    setDraft(emptyFilters);
    void navigate({ to: ".", search: (prev) => ({ ...prev, ...emptyFilters, pagina: 1 }) });
  };
  const set = (key: keyof typeof emptyFilters) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  const sortKey = search.orden in sorters ? search.orden : "fecha";
  const getter = sorters[sortKey] ?? ((o: ProductionOrder) => o.orderDate);
  const sign = search.dir === "asc" ? 1 : -1;
  const sorted = [...(orders.data ?? [])].sort((a, b) => {
    const x = getter(a);
    const y = getter(b);
    return (x < y ? -1 : x > y ? 1 : a.docNum - b.docNum) * sign;
  });
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(pages, search.pagina));
  const rows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const SortHead = ({ id, label, right }: { id: string; label: string; right?: boolean }) => {
    const active = sortKey === id;
    const Icon = !active ? ArrowUpDown : search.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th className={cn("whitespace-nowrap px-4 py-3 font-semibold", right && "text-right")}>
        <button
          type="button"
          className={cn("inline-flex items-center gap-1.5 hover:text-foreground", active && "text-foreground")}
          onClick={() =>
            void navigate({
              to: ".",
              search: (prev) => ({
                ...prev,
                orden: id,
                dir: active && search.dir === "asc" ? "desc" : "asc",
                pagina: 1,
              }),
            })
          }
        >
          {label}
          <Icon className="size-3.5" />
        </button>
      </th>
    );
  };

  const field = "grid gap-1.5";

  return (
    <div className="mx-auto max-w-7xl">
      <h1 className="text-3xl font-extrabold tracking-tight">Consulta de órdenes de fabricación</h1>

      <form
        onSubmit={apply}
        className="mt-6 grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className={field}>
          <Label htmlFor="f-of">Nº de orden de fabricación</Label>
          <Input id="f-of" inputMode="numeric" value={draft.of} onChange={set("of")} />
        </div>
        <div className={field}>
          <Label htmlFor="f-articulo">Código de artículo</Label>
          <Input id="f-articulo" value={draft.articulo} onChange={set("articulo")} />
        </div>
        <div className={field}>
          <Label htmlFor="f-descripcion">Descripción</Label>
          <Input id="f-descripcion" value={draft.descripcion} onChange={set("descripcion")} />
        </div>
        <div className={field}>
          <Label htmlFor="f-planificada">Cantidad planificada</Label>
          <Input
            id="f-planificada"
            type="number"
            inputMode="decimal"
            step="any"
            value={draft.planificada}
            onChange={set("planificada")}
          />
        </div>
        <div className={field}>
          <Label htmlFor="f-fabricada">Cantidad fabricada</Label>
          <Input
            id="f-fabricada"
            type="number"
            inputMode="decimal"
            step="any"
            value={draft.fabricada}
            onChange={set("fabricada")}
          />
        </div>
        <div className={field}>
          <Label htmlFor="f-desde">Fecha de orden desde</Label>
          <Input id="f-desde" type="date" value={draft.desde} onChange={set("desde")} />
        </div>
        <div className={field}>
          <Label htmlFor="f-hasta">Fecha de orden hasta</Label>
          <Input id="f-hasta" type="date" value={draft.hasta} onChange={set("hasta")} />
        </div>
        <div className={field}>
          <Label htmlFor="f-lote">Lote fabricado</Label>
          <Input id="f-lote" value={draft.lote} onChange={set("lote")} />
        </div>
        <div className="flex items-end gap-2">
          <Button type="submit" className="flex-1">
            <Search className="size-4" />
            Buscar
          </Button>
          <Button type="button" variant="outline" onClick={clear}>
            Limpiar
          </Button>
        </div>
      </form>

      <div className="mt-6 overflow-hidden rounded-lg border border-border bg-card">
        {orders.isPending ? (
          <div className="grid gap-3 p-5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : orders.isError ? (
          <div className="p-5">
            <EmptyState
              title="No se han podido cargar las órdenes"
              text="Comprueba la conexión y vuelve a intentarlo."
            />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No hay órdenes con esos filtros"
              text="Cambia o limpia los filtros para ver más resultados."
            />
          </div>
        ) : (
          <div className={cn("overflow-x-auto", orders.isPlaceholderData && "opacity-60")}>
            <table className="w-full min-w-[920px] text-sm">
              <thead className="border-b border-border bg-muted text-left text-muted-foreground">
                <tr>
                  <SortHead id="of" label="Nº OF" />
                  <SortHead id="articulo" label="Artículo" />
                  <SortHead id="planificada" label="Planificada" right />
                  <SortHead id="fabricada" label="Fabricada" right />
                  <SortHead id="fecha" label="Fecha de orden" />
                  <th className="px-4 py-3 font-semibold">Lotes fabricados</th>
                  <SortHead id="estado" label="Estado" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((o) => (
                  <tr key={o.docNum} className="hover:bg-accent/40">
                    <td className="px-4 py-3">
                      <Link
                        to="/ordenes/$docNum"
                        params={{ docNum: String(o.docNum) }}
                        className="font-display text-base font-bold tabular-nums text-primary underline-offset-4 hover:underline"
                      >
                        {o.docNum}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium tabular-nums">{o.itemCode}</p>
                      <p className="text-muted-foreground">{o.itemName}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{fmtQty(o.plannedQty, o.uom)}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      {fmtQty(o.producedQty, o.uom)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{fmtDate(o.orderDate)}</td>
                    <td className="px-4 py-3">
                      {o.lots.length === 0 ? (
                        <span className="text-muted-foreground">Sin lotes</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {o.lots.map((l) => (
                            <span
                              key={l.batch}
                              className="rounded bg-secondary px-2 py-0.5 text-xs font-medium tabular-nums text-secondary-foreground"
                            >
                              {l.batch}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {orders.data && sorted.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              {sorted.length} {sorted.length === 1 ? "orden" : "órdenes"} · Página {page} de {pages}
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, pagina: page - 1 }) })}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                disabled={page >= pages}
                onClick={() => void navigate({ to: ".", search: (prev) => ({ ...prev, pagina: page + 1 }) })}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
