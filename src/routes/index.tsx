import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";

import { ProductionOverview } from "@/components/production/production-overview";
import { NewOrderDialog } from "@/components/production/new-order-dialog";
import { Button } from "@/components/ui/button";

/** fecha: any day of the calendar page shown; dia: the day opened in detail. */
type CalendarSearch = { fecha?: string | undefined; dia?: string | undefined };

function validateSearch(raw: Record<string, unknown>): CalendarSearch {
  const out: CalendarSearch = {};
  for (const key of ["fecha", "dia"] as const) {
    const value = raw[key];
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) out[key] = value;
  }
  return out;
}

export const Route = createFileRoute("/")({
  validateSearch,
  head: () => ({
    meta: [
      { title: "Producción contra stock · Aceitunas Juanfra" },
      {
        name: "description",
        content: "Crea y libera órdenes de fabricación de los artículos que se fabrican contra stock.",
      },
      { property: "og:title", content: "Producción contra stock · Aceitunas Juanfra" },
      {
        property: "og:description",
        content: "Crea y libera órdenes de fabricación de los artículos que se fabrican contra stock.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProductionPage,
});

function ProductionPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [dialog, setDialog] = useState({ session: 0, open: false });

  const openDialog = () => setDialog((d) => ({ session: d.session + 1, open: true }));

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">Producción contra stock</h1>
          <p className="mt-1 text-muted-foreground">
            Situación y previsión de las órdenes de fabricación.
          </p>
        </div>
        <Button size="lg" className="h-14 px-6 text-base" onClick={openDialog}>
          <Plus className="size-5" />
          Nueva orden de fabricación
        </Button>
      </div>

      <ProductionOverview
        date={search.fecha}
        day={search.dia}
        onChange={(next) =>
          void navigate({ to: ".", search: (prev) => ({ ...prev, ...next }), resetScroll: false })
        }
      />

      <NewOrderDialog
        key={dialog.session}
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
      />
    </div>
  );
}
