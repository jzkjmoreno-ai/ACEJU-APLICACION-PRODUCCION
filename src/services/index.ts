import { createMockApi } from "./mock/adapter";
import type { ProductionApi } from "./types";

// Single entry point the screens use. Today it is the demo adapter; the real one will be an
// HTTP client for the company's own backend (never SAP Service Layer from the browser) that
// implements the same ProductionApi contract, so no screen changes.
const mock = createMockApi();

export const api: ProductionApi = mock;
export const isDemo = true;
export const resetDemoData = () => mock.reset();

export * from "./types";
