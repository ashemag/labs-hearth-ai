import { ArrowDown, ArrowUp, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

export interface StageField {
    key: number;
    id?: number;
    name: string;
    target: string;
}

interface StageFieldsProps {
    stages: StageField[];
    setStages: (stages: StageField[]) => void;
}

const maxStages = 12;
const item = "gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-gray-900 focus:bg-gray-50 [&>svg]:text-gray-500";

export default function StageFields({ stages, setStages }: StageFieldsProps) {
    const update = (key: number, change: Partial<StageField>) =>
        setStages(stages.map((stage) => (stage.key === key ? { ...stage, ...change } : stage)));
    const move = (from: number, to: number) => {
        const next = [...stages];
        next.splice(to, 0, ...next.splice(from, 1));
        setStages(next);
    };

    return (
        <fieldset className="grid min-w-0 gap-2">
            <legend className="sr-only">Stages</legend>
            <div aria-hidden="true" className="flex gap-2 text-[13px] font-medium text-gray-500">
                <span className="flex-1">Stages</span>
                <span className="w-20">Target</span>
                <span className="w-8" />
            </div>
            {stages.map((stage, index) => (
                <div key={stage.key} className="flex gap-2">
                    <Input
                        aria-label={`Stage ${index + 1} name`}
                        autoComplete="off"
                        placeholder="Stage name"
                        value={stage.name}
                        onChange={(e) => update(stage.key, { name: e.target.value })}
                        className="flex-1"
                    />
                    <Input
                        aria-label={`Target for ${stage.name || `stage ${index + 1}`}, optional`}
                        autoComplete="off"
                        type="number"
                        min={1}
                        max={1_000_000}
                        step={1}
                        inputMode="numeric"
                        placeholder="None"
                        value={stage.target}
                        onChange={(e) => update(stage.key, { target: e.target.value })}
                        className="w-20 shrink-0 tabular-nums"
                    />
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Options for ${stage.name || `stage ${index + 1}`}`}
                                className="text-gray-500"
                            >
                                <MoreHorizontal className="h-4 w-4" />
                            </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40 rounded-xl border-gray-200 p-1.5 shadow-lg shadow-gray-900/5">
                            <DropdownMenuItem className={item} disabled={index === 0} onSelect={() => move(index, index - 1)}>
                                <ArrowUp />
                                Move up
                            </DropdownMenuItem>
                            <DropdownMenuItem className={item} disabled={index === stages.length - 1} onSelect={() => move(index, index + 1)}>
                                <ArrowDown />
                                Move down
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                className={item}
                                disabled={stages.length === 1}
                                onSelect={() => setStages(stages.filter(({ key }) => key !== stage.key))}
                            >
                                <Trash2 />
                                Remove
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            ))}
            {stages.length < maxStages && (
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setStages([...stages, {
                        key: Math.max(...stages.map(({ key }) => key)) + 1,
                        name: "",
                        target: "",
                    }])}
                    className="-ml-2 justify-self-start text-gray-500"
                >
                    <Plus className="h-3.5 w-3.5" />
                    Add stage
                </Button>
            )}
        </fieldset>
    );
}
