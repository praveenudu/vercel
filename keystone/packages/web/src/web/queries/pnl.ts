import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";

export const usePnl = (year: number, scope: string) => useQuery(orpc.pnl.statement.queryOptions({ input: { year, scope } }));
