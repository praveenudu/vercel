import { useQuery } from "@tanstack/react-query";
import { orpc } from "../lib/api";
import { useAction } from "./common";

export const useIntakeStatus = () => useQuery(orpc.intake.status.queryOptions());
export const useIntakeQueue = () => useQuery(orpc.intake.queue.queryOptions());
export const useAnalyzeDocument = () => useAction(orpc.intake.analyze.mutationOptions());
export const useReanalyzeDocument = () => useAction(orpc.intake.reanalyze.mutationOptions());
export const useDismissExtraction = () => useAction(orpc.intake.dismiss.mutationOptions());
export const useApplyExtraction = () => useAction(orpc.intake.apply.mutationOptions());
