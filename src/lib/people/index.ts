import { createAdminClient } from "@/lib/supabase/admin";

export interface Person {
  id: number;
  user_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface PersonNote {
  id: number;
  user_id: string;
  people_id: number;
  note: string;
  source_type: string | null;
  source_message_ts: string | null;
  source_channel: string | null;
  created_at: string;
}

export interface PersonCompliment {
  id: number;
  user_id: string;
  people_id: number;
  compliment: string;
  context: string | null;
  created_at: string;
}

export interface PersonTodo {
  id: number;
  user_id: string;
  people_id: number;
  task: string;
  due_date: string | null;
  completed: boolean;
  created_at: string;
}

const personFields = "id, user_id, name, created_at, updated_at";
const noteFields = "id, user_id, people_id, note, source_type, source_message_ts, source_channel, created_at";

async function matchingNames(userId: string, searchTerm: string, partial: boolean): Promise<Person[]> {
  const term = searchTerm.trim().toLowerCase();
  if (!term) return [];
  const literal = term.replace(/[\\%_]/g, "\\$&");
  const { data, error } = await createAdminClient()
    .from("people")
    .select(personFields)
    .eq("user_id", userId)
    .ilike("name", partial ? `%${literal}%` : literal)
    .order("name");
  if (error) throw error;
  // PostgREST also interprets * as a wildcard. Never attach a note on that basis.
  return (data || []).filter(({ name }) => (partial ? name.toLowerCase().includes(term) : name.toLowerCase() === term));
}

export function findPeopleByPartialName(userId: string, name: string) {
  return matchingNames(userId, name, true);
}

export function findPeopleByExactName(userId: string, name: string) {
  return matchingNames(userId, name, false);
}

export async function findMatchingPeople(userId: string, name: string) {
  const exact = await findPeopleByExactName(userId, name);
  return exact.length ? exact : findPeopleByPartialName(userId, name);
}

export async function findPersonByName(userId: string, name: string): Promise<Person | null> {
  const matches = await findMatchingPeople(userId, name);
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Get all people for a user
 */
export async function getAllPeople(userId: string): Promise<Person[]> {
  const { data, error } = await createAdminClient()
    .from("people")
    .select(personFields)
    .eq("user_id", userId)
    .order("name", { ascending: true });

  if (error) {
    throw error;
  }

  return data || [];
}

/**
 * Create a new person
 */
export async function createPerson(userId: string, name: string): Promise<Person> {
  const { data, error } = await createAdminClient()
    .from("people")
    .insert({ user_id: userId, name })
    .select(personFields)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Add a note for a person
 */
export async function addPersonNote(
  userId: string,
  peopleId: number,
  note: string,
  options?: {
    sourceType?: string;
    sourceMessageTs?: string;
    sourceChannel?: string;
  },
): Promise<PersonNote> {
  const { data, error } = await createAdminClient()
    .from("people_notes")
    .insert({
      user_id: userId,
      people_id: peopleId,
      note,
      source_type: options?.sourceType || null,
      source_message_ts: options?.sourceMessageTs || null,
      source_channel: options?.sourceChannel || null,
    })
    .select(noteFields)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Add a compliment from a person
 */
export async function addPersonCompliment(
  userId: string,
  peopleId: number,
  compliment: string,
  context?: string,
): Promise<PersonCompliment> {
  const { data, error } = await createAdminClient()
    .from("people_compliments")
    .insert({
      user_id: userId,
      people_id: peopleId,
      compliment,
      context: context || null,
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Add a todo for a person
 */
export async function addPersonTodo(
  userId: string,
  peopleId: number,
  task: string,
  dueDate?: string,
): Promise<PersonTodo> {
  const { data, error } = await createAdminClient()
    .from("rolodex_todos")
    .insert({
      user_id: userId,
      people_id: peopleId,
      task,
      due_date: dueDate || null,
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Get all notes for a person
 */
export async function getPersonNotes(userId: string, peopleId: number): Promise<PersonNote[]> {
  const { data, error } = await createAdminClient()
    .from("people_notes")
    .select(noteFields)
    .eq("user_id", userId)
    .eq("people_id", peopleId)
    .order("created_at", { ascending: false });

  if (error) {
    throw error;
  }

  return data || [];
}
