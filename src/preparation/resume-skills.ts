/** One skill of the profile and the group it is listed under, such as "Front-End". */
export interface ResumeSkill { name: string; group: string }

/** The group of a skill that comes without one: a LinkedIn top skill or an entry of the old flat list. */
export const DEFAULT_SKILL_GROUP = "Outros";

type Data = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const isObject = (value: unknown): value is Data => !!value && typeof value === "object" && !Array.isArray(value);

/** Why a `skills` or `skillGroups` value is not a list of skills, or null when it is. */
export function skillsShapeError(data: Data): string | null {
  const { skills, skillGroups } = data;
  if (skills !== undefined) {
    if (!Array.isArray(skills)) return "skills must be an array.";
    if (!skills.every(item => typeof item === "string" || (isObject(item) && typeof item.name === "string" && (item.group === undefined || typeof item.group === "string"))))
      return "skills must contain technology names, each one a name or { name, group }.";
  }
  if (skillGroups !== undefined) {
    if (!Array.isArray(skillGroups)) return "skillGroups must be an array.";
    if (!skillGroups.every(group => isObject(group) && (group.name === undefined || typeof group.name === "string") && Array.isArray(group.items) && group.items.every(item => typeof item === "string")))
      return "skillGroups must contain groups with a name and a list of technology names.";
  }
  return null;
}

/**
 * The profile's skills as `{ name, group }`, in reading order: the old
 * `skillGroups` first, then `skills`, whose plain names (the old flat list)
 * and entries without a group go to {@link DEFAULT_SKILL_GROUP}. Names are
 * kept as written; a name repeated in any case keeps its first group.
 */
export function resumeSkills(data: Data | null | undefined): ResumeSkill[] {
  if (!data) return [];
  const listed = [
    ...(Array.isArray(data.skillGroups) ? data.skillGroups : []).flatMap(group => (isObject(group) && Array.isArray(group.items) ? group.items.map(name => ({ name, group: group.name })) : [])),
    ...(Array.isArray(data.skills) ? data.skills : []).map(item => (isObject(item) ? { name: item.name, group: item.group } : { name: item, group: "" })),
  ];
  const seen = new Set<string>();
  return listed.flatMap(item => {
    const name = text(item.name);
    if (!name || seen.has(name.toLowerCase())) return [];
    seen.add(name.toLowerCase());
    return [{ name, group: text(item.group) || DEFAULT_SKILL_GROUP }];
  });
}

/** The skills by group, groups in the order their first skill appears. */
export function skillGroups(skills: ResumeSkill[]): { name: string; items: string[] }[] {
  const groups = new Map<string, { name: string; items: string[] }>();
  for (const skill of skills) {
    const key = skill.group.toLowerCase();
    if (!groups.has(key)) groups.set(key, { name: skill.group, items: [] });
    groups.get(key)!.items.push(skill.name);
  }
  return [...groups.values()];
}
