import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getFunnelProgress } from "../funnel";
import type { ListUpdates, RolodexList } from "../types";
import EditListDialog from "./EditListDialog";

interface FunnelSummaryProps {
    list: RolodexList;
    onSave: (updates: ListUpdates) => Promise<void>;
}

export default function FunnelSummary({ list, onSave }: FunnelSummaryProps) {
    const [editing, setEditing] = useState(false);
    const stages = getFunnelProgress(list);
    const hasTargets = stages.some((stage) => stage.target);

    return (
        <section aria-label={`${list.name} progress`} className="border-t border-gray-200 pb-5 pt-4">
            <ol className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-x-4 gap-y-5 sm:gap-x-8">
                {stages.map((stage) => (
                    <li key={stage.id} className="flex min-w-0 flex-col">
                        <p className="mb-auto break-words text-[13px] leading-5 text-gray-500">{stage.name}</p>
                        <p className="mt-1 whitespace-nowrap text-gray-900">
                            <span className="text-2xl font-medium tabular-nums tracking-tight">{stage.reached}</span>
                            {stage.target && (
                                <span className="text-sm tabular-nums text-gray-500">
                                    <span aria-hidden="true"> / {stage.target}</span>
                                    <span className="sr-only"> of {stage.target}</span>
                                </span>
                            )}
                        </p>
                        {hasTargets && (
                            <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full">
                                {stage.target && (
                                    <div className="h-full rounded-full bg-gray-100">
                                        <div
                                            className="h-full rounded-full bg-gray-900 transition-[width] duration-300"
                                            style={{ width: `${Math.min(100, (stage.reached / stage.target) * 100)}%` }}
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                        <p className="mt-2 text-xs tabular-nums text-gray-500">{stage.current} here now</p>
                    </li>
                ))}
            </ol>
            <Button
                variant="ghost"
                size="sm"
                onClick={() => setEditing(true)}
                className="-ml-2.5 mt-3 text-gray-500 hover:text-gray-900"
            >
                {hasTargets ? "Edit stages and targets" : "Set targets"}
            </Button>
            <EditListDialog list={list} open={editing} onClose={() => setEditing(false)} onSave={onSave} />
        </section>
    );
}
