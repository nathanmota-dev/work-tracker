type Data = Record<string, unknown>;

/** Readers for the loose values of a resume data file: a trimmed text, a list of texts and a list of entries. */
export const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
export const strings = (value: unknown) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
export const objects = (value: unknown): Data[] => (Array.isArray(value) ? value.filter((item): item is Data => !!item && typeof item === "object" && !Array.isArray(item)) : []);
