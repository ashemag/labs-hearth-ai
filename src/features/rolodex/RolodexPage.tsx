"use client";

import dynamic from "next/dynamic";
import { useState, useCallback, useMemo, useEffect } from "react";
import { Plus } from "lucide-react";
import ChatWidget from "@/components/ChatWidget";
import SketchedHearth from "@/components/hearth/SketchedHearth";
import AddToFunnel from "./components/AddToFunnel";
import ContactContextMenu from "./components/ContactContextMenu";
import FunnelSummary from "./components/FunnelSummary";
import { useContactCreation } from "./hooks/useContactCreation";
import { useRolodexLists } from "./hooks/useRolodexLists";
import type { Contact } from "./types";
import RolodexHeader from "./components/RolodexHeader";
import DeleteContactDialog from "./components/DeleteContactDialog";
import TodoSheet from "./components/TodoSheet";
import BoostSheet from "./components/BoostSheet";
import ListTabs from "./components/ListTabs";
import ContactGroups from "./components/ContactGroups";
import ViewMenu from "./components/ViewMenu";
import { getVisibleContacts, groupByStage, groupContacts, sortByActivity } from "./grouping";
import { useRolodexBootstrap } from "./hooks/useRolodexBootstrap";
import { useViewPreferences } from "./hooks/useViewPreferences";
import { useContactSelection } from "./hooks/useContactSelection";
import { useContactNavigation } from "./hooks/useContactNavigation";
import { useContactVisibility } from "./hooks/useContactVisibility";

const ProfilePanel = dynamic(() => import("./components/ProfilePanel"));
const CommandSearchModal = dynamic(() => import("./components/CommandSearchModal"));
const DiscoveryPanel = dynamic(() => import("./components/DiscoveryPanel"));
const AddContactModal = dynamic(() => import("./components/AddContactModal"));
const AddTodoDialog = dynamic(() => import("./components/AddTodoDialog"));

export default function RolodexPage() {
    const {
        authLoading, user, loading, loadFailed, contacts, setContacts, fetchContacts,
        todos, setTodos, allLocations, setAllLocations, standaloneCompliments, setStandaloneCompliments,
    } = useRolodexBootstrap();
    const {
        lists, activeList, setActiveList, defaultListId, hiddenListIds, setHiddenListIds, loadingLists,
        funnel, createList, updateList, deleteList, togglePin, toggleDefault, addMember, changeMembership,
        changeStage, refreshLists,
    } = useRolodexLists(user);
    const { addPerson, addContactToFunnel } = useContactCreation({ contacts, setContacts, fetchContacts, addMember });
    const {
        showTodoSheet, setShowTodoSheet, showLastNote, setShowLastNote,
        groupMode, setGroupMode, showHiddenContacts, setShowHiddenContacts,
    } = useViewPreferences();
    const { selectedContact, openProfile, closeProfile, closeIfSelected, navigate, renderNoteWithMentions } =
        useContactNavigation(contacts);
    const [showAddModal, setShowAddModal] = useState(false);
    const [showDiscovery, setShowDiscovery] = useState(false);
    const [showBoostSheet, setShowBoostSheet] = useState(false);
    const [showSearch, setShowSearch] = useState(false);
    const [todoContact, setTodoContact] = useState<Contact | null>(null);
    const [deleteContact, setDeleteContact] = useState<Contact | null>(null);

    useEffect(() => {
        function handleShortcut(event: KeyboardEvent) {
            if (event.defaultPrevented || event.isComposing) return;
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                if (event.target instanceof Element && event.target.closest('[role="dialog"], [role="alertdialog"]')) return;
                setShowSearch(true);
            }
        }
        document.addEventListener("keydown", handleShortcut);
        return () => document.removeEventListener("keydown", handleShortcut);
    }, []);

    const contactGroups = useMemo(() => {
        const visible = getVisibleContacts({ contacts, lists, activeList, hiddenListIds, showHiddenContacts });
        if (funnel) return groupByStage(sortByActivity(visible), funnel);
        return groupContacts(visible, groupMode, lists, activeList);
    }, [activeList, contacts, funnel, groupMode, hiddenListIds, lists, showHiddenContacts]);

    const { selectedContacts, clearSelection, onRowClick, onRowMenu, contextMenu, closeMenu } =
        useContactSelection(activeList, contactGroups, openProfile);
    const { busy, toggleVisibility } = useContactVisibility(setContacts, closeIfSelected);
    const handleRowStageChange = useCallback(
        (contactId: number, stageId: number | null) => changeStage([contactId], stageId),
        [changeStage]
    );

    if (authLoading || (user && (loading || loadingLists))) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-white pb-16">
                <SketchedHearth label="Loading your people" />
            </div>
        );
    }

    if (!user || loadFailed) {
        return (
            <div className="h-screen bg-white dark:bg-black flex flex-col items-center justify-center gap-4 px-6 text-center">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                    {user ? "We couldn’t load your contacts." : "We couldn’t load your account."}
                </p>
                <button
                    onClick={() => window.location.reload()}
                    className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-gray-800 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
                >
                    Try again
                </button>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-white text-gray-900 safe-area-inset">
            <RolodexHeader
                user={user}
                onSearch={() => setShowSearch(true)}
                onTodos={() => setShowTodoSheet(true)}
                onBoost={() => setShowBoostSheet(true)}
                onAdd={() => setShowAddModal(true)}
            />

            {showSearch && (
                <CommandSearchModal
                    contacts={contacts}
                    onCreateList={createList}
                    onClose={() => setShowSearch(false)}
                    onSelect={(id) => {
                        setShowSearch(false);
                        setActiveList("all");
                        navigate(id);
                    }}
                />
            )}
            {contextMenu && (
                <ContactContextMenu
                    key={contextMenu.contactId}
                    position={contextMenu}
                    contacts={contacts}
                    selectedContacts={selectedContacts}
                    lists={lists}
                    activeList={activeList}
                    togglingHiddenFor={busy.has(contextMenu.contactId) ? contextMenu.contactId : null}
                    onClose={closeMenu}
                    onAddTodo={setTodoContact}
                    onDelete={setDeleteContact}
                    onToggleHidden={toggleVisibility}
                    onChangeStage={(ids, stageId) => {
                        changeStage(ids, stageId);
                        clearSelection();
                    }}
                    onChangeMembership={changeMembership}
                />
            )}
            {deleteContact && (
                <DeleteContactDialog
                    contact={deleteContact}
                    onClose={() => setDeleteContact(null)}
                    onDeleted={(id) => {
                        closeIfSelected(id);
                        setContacts((people) => people.filter((person) => person.id !== id));
                        setTodos((items) => items.filter((todo) => todo.contactId !== id));
                        void refreshLists();
                    }}
                />
            )}
            {showAddModal && <AddContactModal addPerson={addPerson} onClose={() => setShowAddModal(false)} />}
            {todoContact && (
                <AddTodoDialog contact={todoContact} setTodos={setTodos} onClose={() => setTodoContact(null)} />
            )}
            <TodoSheet
                open={showTodoSheet}
                onOpenChange={setShowTodoSheet}
                contacts={contacts}
                todos={todos}
                setTodos={setTodos}
                onNavigateToContact={navigate}
            />
            <BoostSheet
                open={showBoostSheet}
                onOpenChange={setShowBoostSheet}
                contacts={contacts}
                standaloneCompliments={standaloneCompliments}
                setStandaloneCompliments={setStandaloneCompliments}
                onNavigateToContact={navigate}
            />
            {selectedContact && (
                <ProfilePanel
                    key={selectedContact.id}
                    contact={selectedContact}
                    contacts={contacts}
                    lists={lists}
                    allLocations={allLocations}
                    setAllLocations={setAllLocations}
                    setContacts={setContacts}
                    onClose={closeProfile}
                    onChangeMembership={changeMembership}
                    renderNoteWithMentions={renderNoteWithMentions}
                />
            )}

            <main className="mx-auto w-full max-w-5xl px-5 pb-32 pt-2 sm:px-8 sm:pt-4">
                <h1 className="sr-only">People</h1>

                {contacts.length > 0 && (
                    <>
                        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                            <ListTabs
                                lists={lists}
                                activeList={activeList}
                                setActiveList={setActiveList}
                                onCreateList={createList}
                                onUpdateList={updateList}
                                onTogglePin={togglePin}
                                defaultListId={defaultListId}
                                onToggleDefault={toggleDefault}
                                onDeleteList={deleteList}
                                hiddenListIds={hiddenListIds}
                                setHiddenListIds={setHiddenListIds}
                                onDiscover={() => setShowDiscovery(true)}
                            />
                            <ViewMenu
                                isFunnel={!!funnel}
                                groupMode={groupMode}
                                setGroupMode={setGroupMode}
                                showLastNote={showLastNote}
                                setShowLastNote={setShowLastNote}
                                hiddenCount={contacts.filter((contact) => contact.hidden).length}
                                showHiddenContacts={showHiddenContacts}
                                setShowHiddenContacts={setShowHiddenContacts}
                            />
                        </div>

                        {showDiscovery && (
                            <DiscoveryPanel contacts={contacts} addPerson={addPerson} onClose={() => setShowDiscovery(false)} />
                        )}

                        {funnel && (
                            <div key={funnel.id}>
                                <FunnelSummary list={funnel} onSave={(updates) => updateList(funnel.id, updates)} />
                                <AddToFunnel
                                    list={funnel}
                                    contacts={contacts}
                                    onAddContact={(contactId) => addContactToFunnel(funnel.id, contactId)}
                                    onAddEntry={(entry) => addPerson(entry, funnel.id)}
                                />
                            </div>
                        )}

                        {contactGroups.length > 0 ? (
                            <ContactGroups
                                groups={contactGroups}
                                selectedContacts={selectedContacts}
                                selectedContactId={selectedContact?.id ?? null}
                                showLastNote={showLastNote}
                                onRowClick={onRowClick}
                                onRowMenu={onRowMenu}
                                renderNoteWithMentions={renderNoteWithMentions}
                                funnel={funnel}
                                onStageChange={handleRowStageChange}
                            />
                        ) : (
                            <div className="border-t border-gray-200 py-20 text-center">
                                <p className="text-sm font-medium text-gray-900">No one here yet</p>
                                <p className="mt-1 text-[13px] text-gray-500">
                                    {activeList === "curated"
                                        ? "People appear here once you write a note about them."
                                        : funnel
                                            ? "Add the first person with the field above."
                                        : typeof activeList === "number"
                                            ? "Open the menu on anyone’s row to add them to this list."
                                            : "Everyone is hidden right now."}
                                </p>
                                {activeList !== "all" && !funnel && (
                                    <button
                                        type="button"
                                        onClick={() => setActiveList("all")}
                                        className="mt-5 rounded-full border border-gray-300 px-4 py-1.5 text-[13px] font-medium text-gray-900 transition-colors hover:bg-gray-50"
                                    >
                                        See everyone
                                    </button>
                                )}
                            </div>
                        )}
                    </>
                )}

                {/* Empty State */}
                {contacts.length === 0 && (
                    <div className="py-24 text-center">
                        <p className="text-base font-medium tracking-tight text-gray-900">Start with one person</p>
                        <p className="mt-1.5 text-[13px] text-gray-500">Add someone by name, or by their X handle.</p>
                        <button
                            type="button"
                            onClick={() => setShowAddModal(true)}
                            className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-gray-900 py-2 pl-3.5 pr-4 text-[13px] font-medium text-white transition-colors hover:bg-gray-700"
                        >
                            <Plus className="h-3.5 w-3.5" />
                            Add someone
                        </button>
                    </div>
                )}
            </main>

            <ChatWidget sidePanelOpen={!!selectedContact} />
        </div>
    );
}
