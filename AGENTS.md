<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Screens reach data only through `api` from `src/services` (contract in `src/services/types.ts`). Why: the demo adapter in `src/services/mock` must be swappable for an HTTP client of the company's own backend without touching screens.
- The browser never talks to SAP Business One Service Layer or SQL Server and never stores SAP credentials (the settings screen only sends them to the backend, which never returns the password); SAP writes go through Service Layer from the backend only, never direct SQL. Why: required by the client's architecture spec.
- Production rules (proportional consumption, FIFO, lot adjustment, header-item exclusion) live as pure functions in `src/services/rules.ts`, covered by `src/test/production-rules.test.ts`. Why: the adapter and the screens that preview a movement must agree.
- Every transactional call carries an idempotency key and disables its button while pending. Why: no duplicate SAP movements on double click or retry.
- UI copy is Spanish; quantities show their unit of measure.
- Consumption requires a confirmed real produced quantity equal to the lots total; any lot change clears the confirmation (`isProductionConfirmed` in `rules.ts`, enforced in the adapter too). Why: lots are registered first, then materials are consumed.
- Demo articles and lists of materials in `src/services/mock/seed.ts` mirror the client's SAP screens (per `BOM_BASE` header units, repeated component lines kept); the consumption proposal allocates stock line by line from what earlier lines left. Why: real structures repeat an item, and two lines must not be offered the same lot stock.
