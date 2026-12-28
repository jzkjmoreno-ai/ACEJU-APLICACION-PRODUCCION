import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, PlugZap } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/production/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { newKey, showError } from "@/lib/format";
import { api, isDemo } from "@/services";
import { sapConnectionQuery } from "@/services/queries";
import { sapConnectionError } from "@/services/rules";
import type { SapConnectionSettings } from "@/services/types";

export const Route = createFileRoute("/configuracion")({
  head: () => ({
    meta: [
      { title: "Configuración de SAP · Aceitunas Juanfra" },
      { name: "description", content: "Acceso al Service Layer de SAP Business One." },
      { property: "og:title", content: "Configuración de SAP · Aceitunas Juanfra" },
      { property: "og:description", content: "Acceso al Service Layer de SAP Business One." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const saved = useQuery(sapConnectionQuery());

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-extrabold tracking-tight">Configuración de SAP</h1>
      <p className="mt-1 text-muted-foreground">Acceso al Service Layer de SAP Business One.</p>

      {isDemo && (
        <div className="mt-5 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <p className="font-semibold">Modo demostración: todavía no se conecta con SAP.</p>
          <p className="mt-1">
            La contraseña no se guarda y el resto de datos se pierde al recargar la página. Como vuestro
            servidor SAP solo es accesible desde la empresa, la conexión real necesitará un servicio
            instalado en vuestra red.
          </p>
        </div>
      )}

      <div className="mt-5">
        {saved.isPending ? (
          <Skeleton className="h-96" />
        ) : saved.isError ? (
          <EmptyState title="No se ha podido cargar la configuración" text="Vuelve a intentarlo." />
        ) : (
          <ConnectionForm saved={saved.data} />
        )}
      </div>
    </div>
  );
}

function ConnectionForm({ saved }: { saved: SapConnectionSettings }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    serviceUrl: saved.serviceUrl,
    companyDb: saved.companyDb,
    userName: saved.userName,
    password: "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [testResult, setTestResult] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);

  const save = useMutation({
    mutationFn: () => api.sapConnection.save({ ...form, idempotencyKey }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sap-connection"] });
      setForm((f) => ({ ...f, password: "" }));
      setIdempotencyKey(newKey());
      toast.success("Datos de acceso guardados");
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });
  const test = useMutation({
    mutationFn: () => api.sapConnection.test(form),
    onSuccess: (result) => setTestResult(result.message),
    onError: showError,
  });
  const busy = save.isPending || test.isPending;

  const run = (action: () => void) => {
    const found = sapConnectionError({ ...form, hasPassword: saved.hasPassword });
    setProblem(found);
    setTestResult("");
    if (!found && !busy) action();
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    run(() => save.mutate());
  };
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setProblem(null);
    setTestResult("");
  };

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5 rounded-lg border border-border bg-card p-6">
      <div className="grid gap-2">
        <Label htmlFor="sap-url">Dirección del Service Layer</Label>
        <Input
          id="sap-url"
          type="url"
          placeholder="https://servidor-sap:50000/b1s/v1"
          value={form.serviceUrl}
          onChange={set("serviceUrl")}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="sap-db">Base de datos de la empresa</Label>
        <Input id="sap-db" autoComplete="off" value={form.companyDb} onChange={set("companyDb")} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor="sap-user">Usuario de SAP</Label>
          <Input id="sap-user" autoComplete="off" value={form.userName} onChange={set("userName")} />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="sap-password">Contraseña</Label>
          <Input
            id="sap-password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={set("password")}
          />
          {saved.hasPassword && (
            <p className="text-xs text-muted-foreground">
              Ya hay una contraseña. Déjalo vacío para mantenerla.
            </p>
          )}
        </div>
      </div>

      {problem && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {problem}
        </p>
      )}
      {testResult && (
        <p role="status" className="rounded-md bg-muted px-4 py-3 text-sm">
          {testResult}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="lg" disabled={busy} onClick={() => run(() => test.mutate())}>
          {test.isPending ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
          Probar conexión
        </Button>
        <Button type="submit" size="lg" disabled={busy}>
          {save.isPending && <Loader2 className="size-4 animate-spin" />}
          {save.isPending ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
