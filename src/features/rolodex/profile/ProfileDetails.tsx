import { useId, useState } from "react";
import { MapPin, Pencil } from "lucide-react";
import { getContactLocation } from "../grouping";
import { EditorActions, cancelOnEscape } from "./EditorActions";
import { addLocation, suggestLocations, type ProfileProps } from "./model";
import { saveField, useProfileAction } from "./useProfileAction";

const field = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-white";
const pencil = "ml-1.5 inline-block h-3 w-3 text-gray-400 opacity-0 transition-opacity group-hover:opacity-100";

function Bio(props: ProfileProps) {
    const { contact } = props;
    const bio = contact.custom_bio || contact.x_profile?.bio || contact.linkedin_profile?.headline;
    const [draft, setDraft] = useState<string | null>(null);
    const { pending, run } = useProfileAction();
    const cancel = () => setDraft(null);

    if (draft === null) {
        return (
            <button onClick={() => setDraft(bio || "")} className="group text-left text-sm">
                {bio ? (
                    <span className="break-words leading-relaxed text-gray-700 dark:text-gray-300">{bio}<Pencil className={pencil} /></span>
                ) : (
                    <span className="text-gray-400 dark:text-gray-500">Add bio</span>
                )}
            </button>
        );
    }

    return (
        <form
            className="space-y-2"
            onKeyDown={(event) => cancelOnEscape(event, cancel)}
            onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                    await saveField(props, "custom_bio", draft.trim() || null);
                    cancel();
                });
            }}
        >
            <textarea
                aria-label="Bio" placeholder="Add a bio..." autoFocus rows={3} className={`${field} resize-none`}
                value={draft} disabled={pending} onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        event.currentTarget.form?.requestSubmit();
                    }
                }}
            />
            <EditorActions pending={pending} cancel={cancel} showLabels />
        </form>
    );
}

interface LocationProps extends ProfileProps {
    allLocations: string[];
    setAllLocations: React.Dispatch<React.SetStateAction<string[]>>;
}

function Location({ allLocations, setAllLocations, ...props }: LocationProps) {
    const location = getContactLocation(props.contact);
    const [draft, setDraft] = useState<string | null>(null);
    const [index, setIndex] = useState(0);
    const [suggesting, setSuggesting] = useState(false);
    const suggestions = suggesting ? suggestLocations(allLocations, draft ?? "") : [];
    const active = index < suggestions.length ? index : 0;
    const listId = useId();
    const { pending, run } = useProfileAction();

    function change(value: string | null, showSuggestions = false) {
        setSuggesting(showSuggestions);
        setDraft(value);
        setIndex(0);
    }

    if (draft === null) {
        return (
            <button onClick={() => change(location || "")} className="group flex items-center gap-2 text-sm">
                <MapPin className="h-4 w-4 shrink-0 text-gray-400" />
                {location ? (
                    <span className="break-words text-gray-700 dark:text-gray-300">{location}<Pencil className={pencil} /></span>
                ) : (
                    <span className="text-gray-400 dark:text-gray-500">Add location</span>
                )}
            </button>
        );
    }

    return (
        <form
            className="space-y-2"
            onKeyDown={(event) => cancelOnEscape(event, () => change(null))}
            onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                    const saved = await saveField(props, "custom_location", draft.trim() || null);
                    if (saved) setAllLocations((previous) => addLocation(previous, saved));
                    change(null);
                });
            }}
        >
            <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-gray-400" />
                <div className="relative flex-1">
                    <input
                        aria-label="Location" role="combobox" aria-autocomplete="list" aria-controls={suggestions.length ? listId : undefined}
                        aria-expanded={suggestions.length > 0} aria-activedescendant={suggestions.length ? `${listId}-${active}` : undefined}
                        placeholder="City, Country" autoFocus className={field} disabled={pending}
                        value={draft} onChange={(event) => change(event.target.value, true)}
                        onKeyDown={(event) => {
                            if (!suggestions.length || event.nativeEvent.isComposing) return;
                            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                event.preventDefault();
                                const delta = event.key === "ArrowDown" ? 1 : -1;
                                setIndex((active + delta + suggestions.length) % suggestions.length);
                            } else if (event.key === "Enter" || (event.key === "Tab" && !event.shiftKey)) {
                                event.preventDefault();
                                change(suggestions[active]);
                            }
                        }}
                    />
                    {suggestions.length > 0 && !pending && (
                        <div id={listId} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-800">
                            {suggestions.map((place, i) => (
                                <button
                                    type="button" key={place} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                                    onMouseDown={(event) => event.preventDefault()} onClick={() => change(place)}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 aria-selected:bg-gray-50 dark:text-gray-300 dark:hover:bg-gray-700 dark:aria-selected:bg-gray-700"
                                >
                                    <MapPin className="h-3 w-3 shrink-0 text-gray-400" />{place}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            </div>
            <EditorActions pending={pending} cancel={() => change(null)} showLabels />
        </form>
    );
}

export default function ProfileDetails(props: LocationProps) {
    return (
        <div className="space-y-2">
            <Bio contact={props.contact} update={props.update} />
            <Location {...props} />
        </div>
    );
}
