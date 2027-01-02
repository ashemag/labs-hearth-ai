import OpenAI from "openai";

const model = "text-embedding-3-small";

export async function generateEmbedding(text: string): Promise<number[]> {
    const [vector] = await generateEmbeddings([text]);
    return vector;
}

/** Each returned vector belongs to the input at the same index. Never drop empty rows silently. */
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
    if (!texts.length) return [];
    const input = texts.map((text) => text.trim().slice(0, 8000));
    if (input.some((text) => !text)) throw new Error("Cannot generate embedding for empty text");

    const client = new OpenAI({ timeout: 20_000, maxRetries: 1 });
    const { data } = await client.embeddings.create({ model, input });
    if (data.length !== input.length) throw new Error("Incomplete embedding response");
    return data.map((row) => row.embedding);
}

export function formatEmbeddingForSupabase(embedding: number[]): string {
    return "[" + embedding.join(",") + "]";
}

/** Saving a note should still work if search indexing is unavailable. */
export async function optionalNoteEmbedding(text: string): Promise<string | null> {
    if (!process.env.OPENAI_API_KEY) return null;
    try {
        return formatEmbeddingForSupabase(await generateEmbedding(text));
    } catch {
        console.warn("Note indexing unavailable");
        return null;
    }
}
