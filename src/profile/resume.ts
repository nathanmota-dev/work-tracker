import { profileDate } from "./dates.ts";
import { resumeSkills, skillGroups } from "../preparation/resume-skills.ts";
import type { ProfileResume, ProjectEntry, ResumeEntry } from "./types.ts";
import { objects, strings, text } from "./values.ts";

type Data = Record<string, unknown>;
const hidden = (item: Data) => ({ ...(Number.isSafeInteger(item.id) && { id: item.id as number }), ...(item.hidden === true && { hidden: true }) });

const work = (item: Data): ResumeEntry => ({
  title: text(item.title) || text(item.position), organization: text(item.company) || text(item.name), start: profileDate(item.start ?? item.startDate),
  end: profileDate(item.end ?? item.endDate), location: text(item.location), bullets: strings(item.highlights).length ? strings(item.highlights) : strings([item.description ?? item.summary]),
  skills: strings(item.techStack), ...hidden(item),
});
const course = (item: Data): ResumeEntry => ({
  title: text(item.degree) || [text(item.studyType), text(item.area)].filter(Boolean).join(" · "), organization: text(item.school) || text(item.institution),
  start: profileDate(item.start ?? item.startDate), end: profileDate(item.end ?? item.endDate), location: text(item.location), bullets: [], skills: [], ...hidden(item),
});

const project = (item: Data): ProjectEntry => ({
  name: text(item.name), description: text(item.description), date: text(item.date), highlights: strings(item.highlights), techStack: strings(item.techStack),
  githubUrl: text(item.githubUrl), deployUrl: text(item.deployUrl), ...hidden(item),
});

/**
 * The candidate's experience, education, projects and grouped skills as the
 * profile lists them, each section in its saved order (the order Profile
 * edits); nothing is written.
 */
export function profileResume(data: Data | null): ProfileResume {
  const named = (entry: ResumeEntry) => !!(entry.organization || entry.title);
  return {
    experience: objects(data?.work).map(work).filter(named),
    education: objects(data?.education).map(course).filter(named),
    projects: objects(data?.projects).map(project).filter(item => item.name),
    skills: skillGroups(resumeSkills(data)),
  };
}
