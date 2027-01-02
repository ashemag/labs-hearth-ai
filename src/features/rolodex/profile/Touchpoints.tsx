import { useMemo, useState } from "react";
import { Calendar, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTimeAgo, type CalendarEvent, type Contact } from "../types";
import type { ProfileProps } from "./model";
import NoteComposer from "./NoteComposer";
import { buildTimeline, formatCalendarEventDate, type TimelineItem } from "./timeline";
import TimelineNote from "./TimelineNote";
import { useProfileActivity } from "./useProfileActivity";

interface TouchpointsProps extends ProfileProps {
    open: boolean;
    contacts: Contact[];
    renderNoteWithMentions: (text: string) => React.ReactNode;
}

function dot(item: TimelineItem, upcoming: boolean) {
    if (item.type === "message" && item.data.is_from_me) return "bg-blue-400";
    if (item.type === "calendar" && upcoming) return "bg-emerald-400 dark:bg-emerald-500";
    if (item.type === "compliment") return "bg-pink-400 dark:bg-pink-500";
    if (item.type === "note" && ["website_analysis", "auto_summary"].includes(item.data.source_type ?? "")) {
        return "bg-violet-400 dark:bg-violet-500";
    }
    return "bg-gray-300 dark:bg-gray-600";
}

function EventRow({ event, upcoming, attach }: { event: CalendarEvent; upcoming: boolean; attach: () => void }) {
    return (
        <>
            <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 truncate text-[13px] text-gray-700 dark:text-gray-300">{event.event_title || "Calendar event"}</p>
                <button onClick={attach} className="rounded-md border border-gray-200 px-1.5 py-0.5 text-[10px] font-medium text-gray-400 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-600 dark:border-gray-800 dark:hover:bg-emerald-900/30">
                    Attach note
                </button>
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-gray-400 dark:text-gray-500">
                <Calendar className="h-3 w-3 shrink-0" />
                <span className="truncate">{formatCalendarEventDate(event.event_start)}</span>
                {event.event_location && <span className="truncate">· {event.event_location}</span>}
                {upcoming && <span className="ml-auto rounded-full bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">upcoming</span>}
            </div>
        </>
    );
}

function Activity({ item }: { item: Exclude<TimelineItem, { type: "note" | "calendar" }> }) {
    if (item.type === "message") {
        const { message_text, is_from_me, message_date } = item.data;
        return (
            <>
                <p className="break-words text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
                    {message_text.length > 150 ? message_text.slice(0, 150) + "..." : message_text}
                </p>
                <p className="mt-1 text-[10px] text-gray-400 dark:text-gray-500">{is_from_me ? "You" : "Them"} · {formatTimeAgo(message_date)}</p>
            </>
        );
    }
    if (item.type === "touchpoint") {
        return (
            <div className="flex items-center justify-between">
                <span className="text-[13px] text-gray-500 dark:text-gray-400">Logged touchpoint</span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500">{formatTimeAgo(item.data.created_at)}</span>
            </div>
        );
    }
    const { compliment, created_at, context } = item.data;
    return (
        <>
            <p className="break-words text-[13px] leading-relaxed text-gray-700 dark:text-gray-300">✨ &ldquo;{compliment}&rdquo;</p>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-gray-400 dark:text-gray-500">
                {formatTimeAgo(created_at)} {context && <span>· {context}</span>}
                <span className="rounded-full bg-pink-50 px-1.5 py-0.5 font-medium text-pink-500 dark:bg-pink-900/30 dark:text-pink-400">compliment</span>
            </div>
        </>
    );
}

export default function Touchpoints({ contact, update, contacts, renderNoteWithMentions, open }: TouchpointsProps) {
    const [attached, setAttached] = useState<CalendarEvent | null>(null);
    const { generating, messages, showMessages, toggleMessages } = useProfileActivity(contact.id, update, open);
    const timeline = useMemo(() => buildTimeline(contact, messages ?? []), [contact, messages]);
    const events = useMemo(() => new Map(contact.calendar_events.map((event) => [event.id, event])), [contact.calendar_events]);

    return (
        <section>
            <div className="mb-4 flex items-center justify-between">
                <h3 className="text-[13px] font-medium text-gray-500 dark:text-gray-400">Touchpoints</h3>
                <div className="flex items-center gap-1.5">
                    {generating && <Loader2 aria-label="Generating summary" className="h-3 w-3 animate-spin text-violet-400 dark:text-violet-500" />}
                    <button
                        onClick={toggleMessages} aria-pressed={showMessages} title={showMessages ? "Hide iMessages" : "Show iMessages"}
                        className={cn("rounded-full border px-2 py-0.5 text-[10px] transition-colors", showMessages
                            ? "border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-400"
                            : "border-gray-200 text-gray-400 hover:text-gray-600 dark:border-gray-700 dark:hover:text-gray-300")}
                    >
                        {!showMessages ? "iMessages" : messages ? "iMessages on" : "..."}
                    </button>
                </div>
            </div>
            <NoteComposer
                contactId={contact.id} contacts={contacts} update={update} attached={attached}
                detach={() => setAttached((current) => current?.id === attached?.id ? null : current)}
            />
            <div className="relative max-h-80 overflow-y-auto pr-1">
                {!timeline.length && <p className="py-4 text-center text-sm italic text-gray-400 dark:text-gray-500">No activity yet</p>}
                <div className="relative space-y-0.5">
                    {timeline.length > 1 && <div className="absolute bottom-3 left-[7px] top-3 w-px bg-gray-200 dark:bg-gray-700/50" />}
                    {timeline.map((item) => {
                        const upcoming = item.timestamp > Date.now();
                        return (
                            <div key={`${item.type}-${item.data.id}`} className={cn("flex gap-3", item.type === "note" ? "py-1" : "py-2")}>
                                <div className="relative z-10 flex w-[15px] shrink-0 justify-center pt-1.5">
                                    <span className={cn("h-[7px] w-[7px] rounded-full ring-[3px] ring-white dark:ring-gray-900", dot(item, upcoming))} />
                                </div>
                                <div className="min-w-0 flex-1 py-0.5">
                                    {item.type === "note" ? (
                                        <TimelineNote
                                            note={item.data} contacts={contacts} update={update}
                                            linkedEvent={item.data.calendar_event_id ? events.get(item.data.calendar_event_id) : undefined}
                                            renderNoteWithMentions={renderNoteWithMentions}
                                        />
                                    ) : item.type === "calendar" ? (
                                        <EventRow event={item.data} upcoming={upcoming} attach={() => setAttached(item.data)} />
                                    ) : <Activity item={item} />}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
