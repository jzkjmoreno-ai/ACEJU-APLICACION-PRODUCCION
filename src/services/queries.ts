import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api } from "./index";
import type { OrderFilters } from "./types";

export const articlesQuery = () =>
  queryOptions({
    queryKey: ["articles", "stock-production"],
    queryFn: () => api.articles.listStockProductionArticles(),
  });

export const componentArticlesQuery = () =>
  queryOptions({
    queryKey: ["articles", "components"],
    queryFn: () => api.articles.listComponentArticles(),
  });

export const sapConnectionQuery = () =>
  queryOptions({
    queryKey: ["sap-connection"],
    queryFn: () => api.sapConnection.get(),
  });

export const ordersQuery = (filters: OrderFilters) =>
  queryOptions({
    queryKey: ["orders", filters],
    queryFn: () => api.orders.search(filters),
    placeholderData: keepPreviousData,
  });

const noFilters: OrderFilters = {
  docNum: "",
  itemCode: "",
  itemName: "",
  plannedQty: "",
  producedQty: "",
  dateFrom: "",
  dateTo: "",
  batch: "",
};

/** Every order, for the production summary. Shares the "orders" key so writes refresh it. */
export const allOrdersQuery = () =>
  queryOptions({
    queryKey: ["orders", noFilters],
    queryFn: () => api.orders.search(noFilters),
  });

export const orderQuery = (docNum: number) =>
  queryOptions({
    queryKey: ["order", docNum],
    queryFn: () => api.orders.get(docNum),
  });

export const proposalQuery = (docNum: number) =>
  queryOptions({
    queryKey: ["proposal", docNum],
    queryFn: () => api.issues.getProposal(docNum),
    staleTime: 0,
    gcTime: 0,
  });

export const printQuery = (docNum: number) =>
  queryOptions({
    queryKey: ["print", docNum],
    queryFn: () => api.print.generate(docNum),
    staleTime: 0,
    gcTime: 0,
  });
