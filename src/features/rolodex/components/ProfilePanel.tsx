"use client";

import { useCallback, useEffect, useState } from "react";
import { Sheet, SheetContent } from "@/components/Sheet";
import { cn } from "@/lib/utils";
import type { Contact, RolodexList } from "../types";
import ContactDetails from "../profile/ContactDetails";
import ProfessionalDetails from "../profile/ProfessionalDetails";
import ProfileDetails from "../profile/ProfileDetails";
import ProfileHeader from "../profile/ProfileHeader";
import ProfileLinks from "../profile/ProfileLinks";
import ProfileLists from "../profile/ProfileLists";
import Touchpoints from "../profile/Touchpoints";
import { updateContact, type ChangeMembership, type ContactChange } from "../profile/model";

interface ProfilePanelProps {
    contact: Contact;
    contacts: Contact[];
    lists: RolodexList[];
    allLocations: string[];
    setAllLocations: React.Dispatch<React.SetStateAction<string[]>>;
    setContacts: React.Dispatch<React.SetStateAction<Contact[]>>;
    onClose: () => void;
    onChangeMembership: ChangeMembership;
    renderNoteWithMentions: (text: string) => React.ReactNode;
}

const tabs = ["Overview", "Contact", "Professional"] as const;

// The parent keys this panel by contact ID. Keep drafts across tabs, never across people.
export default function ProfilePanel({
    contact, contacts, lists, allLocations, setAllLocations, setContacts,
    onClose, onChangeMembership, renderNoteWithMentions,
}: ProfilePanelProps) {
    const [open, setOpen] = useState(true);
    const [tab, setTab] = useState<typeof tabs[number]>("Overview");
    const update = useCallback((change: ContactChange) => {
        setContacts((previous) => updateContact(previous, contact.id, change));
    }, [contact.id, setContacts]);

    useEffect(() => {
        if (open) return;
        // Let Sheet finish sliding out. Switching to another person cancels this close.
        const timer = window.setTimeout(onClose, 300);
        return () => clearTimeout(timer);
    }, [onClose, open]);

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <ProfileHeader contact={contact} update={update} onClose={() => setOpen(false)} />
            <SheetContent className="py-0">
                <div className="sticky top-0 z-20 flex border-b border-gray-100 bg-white px-6 dark:border-gray-800 dark:bg-gray-900">
                    {tabs.map((label) => (
                        <button
                            key={label} onClick={() => setTab(label)} aria-pressed={tab === label}
                            className={cn("relative px-3 py-3 text-sm font-medium transition-colors sm:px-4", tab === label
                                ? "text-gray-900 dark:text-white"
                                : "text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-400")}
                        >
                            {label}
                            {tab === label && <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-gray-900 dark:bg-white" />}
                        </button>
                    ))}
                </div>
                <div hidden={tab !== "Overview"} className="space-y-5 px-6 py-2">
                    <ProfileDetails contact={contact} update={update} allLocations={allLocations} setAllLocations={setAllLocations} />
                    <ProfileLinks contact={contact} update={update} />
                    <ProfileLists contactId={contact.id} lists={lists} onChangeMembership={onChangeMembership} />
                    <Touchpoints open={open} contact={contact} contacts={contacts} update={update} renderNoteWithMentions={renderNoteWithMentions} />
                </div>
                <div hidden={tab !== "Contact"}>
                    <ContactDetails contact={contact} update={update} />
                </div>
                {tab === "Professional" && <ProfessionalDetails contact={contact} />}
            </SheetContent>
        </Sheet>
    );
}
