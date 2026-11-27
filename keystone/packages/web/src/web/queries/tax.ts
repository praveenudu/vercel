import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";
import { useAction } from "./common";

export const useTaxSummary = (year: number) => useQuery(orpc.tax.summary.queryOptions({ input: { year } }));
export const useTaxPackage = (year: number) => useQuery(orpc.tax.package.queryOptions({ input: { year } }));
export const useSaveTaxProfile = () => useAction(orpc.tax.saveProfile.mutationOptions());
export const useSetNotApplicable = () => useAction(orpc.tax.setNotApplicable.mutationOptions());
export const useSetDepreciation = () => useAction(orpc.tax.setDepreciation.mutationOptions());
