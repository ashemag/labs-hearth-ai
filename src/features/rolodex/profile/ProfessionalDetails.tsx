import { Briefcase, ExternalLink, FileText, GraduationCap, MapPin, User } from "lucide-react";
import { parseLinkedInNote, type Contact } from "../types";
import { websiteHref } from "./model";

function History({ title, entries }: {
    title: "Experience" | "Education";
    entries: { title: string; subtitle?: string; dates?: string }[];
}) {
    if (!entries.length) return null;
    const Icon = title === "Experience" ? Briefcase : GraduationCap;
    return (
        <section>
            <h3 className="mb-3 flex items-center gap-1.5 text-[13px] font-medium text-gray-500 dark:text-gray-400">
                <Icon className="h-3 w-3" /> {title}
            </h3>
            <div className="relative pl-5">
                {entries.length > 1 && <div className="absolute bottom-2 left-[3px] top-2 w-px bg-gray-200 dark:bg-gray-700/60" />}
                {entries.map((entry, index) => (
                    <div key={index} className="relative pb-4 last:pb-0">
                        <div className="absolute -left-5 top-[6px] h-[7px] w-[7px] rounded-full bg-gray-300 ring-[3px] ring-white dark:bg-gray-600 dark:ring-gray-900" />
                        <p className="text-[13px] font-medium leading-snug text-gray-900 dark:text-white">{entry.title}</p>
                        {entry.subtitle && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{entry.subtitle}</p>}
                        {entry.dates && <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">{entry.dates}</p>}
                    </div>
                ))}
            </div>
        </section>
    );
}

export default function ProfessionalDetails({ contact }: { contact: Contact }) {
    const note = contact.notes.find((entry) => entry.note.includes("LinkedIn Profile Import"));
    const parsed = note && parseLinkedInNote(note.note);
    const profile = contact.linkedin_profile;
    if (!parsed && !profile) {
        return (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
                    <Briefcase className="h-5 w-5 text-gray-400" />
                </div>
                <p className="text-sm font-medium text-gray-500 dark:text-gray-400">No professional data</p>
                <p className="mt-1 max-w-[220px] text-xs text-gray-400 dark:text-gray-500">Link a LinkedIn profile to see experience, education, and more</p>
            </div>
        );
    }

    const headline = parsed?.headline || profile?.headline;
    const location = parsed?.location || profile?.location;
    const url = websiteHref(parsed?.linkedinUrl || profile?.linkedin_url || "");
    const showRaw = parsed && !parsed.about && !parsed.experience.length && !parsed.education.length;

    return (
        <div className="space-y-6 break-words px-6 py-4">
            <div>
                {headline && <p className="text-[13px] font-medium leading-relaxed text-gray-900 dark:text-white">{headline}</p>}
                {location && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                        <MapPin className="h-3 w-3" /> {location}
                    </div>
                )}
                {url && (
                    <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400">
                        <ExternalLink className="h-3 w-3" /> View LinkedIn profile
                    </a>
                )}
            </div>
            {parsed?.about && (
                <section>
                    <h3 className="mb-2.5 flex items-center gap-1.5 text-[13px] font-medium text-gray-500 dark:text-gray-400">
                        <User className="h-3 w-3" /> About
                    </h3>
                    <p className="text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">{parsed.about}</p>
                </section>
            )}
            <History title="Experience" entries={parsed?.experience.map(({ title, company, dates }) => ({ title, subtitle: company, dates })) ?? []} />
            <History title="Education" entries={parsed?.education.map(({ school, degree }) => ({ title: school, subtitle: degree })) ?? []} />
            {showRaw && (
                <section>
                    <h3 className="mb-2.5 flex items-center gap-1.5 text-[13px] font-medium text-gray-500 dark:text-gray-400">
                        <FileText className="h-3 w-3" /> LinkedIn Import
                    </h3>
                    <p className="whitespace-pre-line text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">{note?.note}</p>
                </section>
            )}
        </div>
    );
}
