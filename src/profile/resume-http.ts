import { failure, postBody } from "../preparation/http.ts";
import { RESUME_SECTIONS, saveResumeSection, type ResumeSection } from "./resume-sections.ts";
import { profileSourcesState } from "./state.ts";

type Broadcast = (event: unknown) => void;
const PREFIX = "/api/profile-resume/";

/**
 * POST /api/profile-resume/{experience|education|skills|certifications|projects}
 * with `{ items }`: the section's whole list, saved in the profile. Answers the
 * profile's state; the change is announced as `profile_resume` and, because
 * the base resume is built from the profile, `resume_sources`.
 */
export async function handleProfileResume(path: string, req: Request, broadcast: Broadcast): Promise<Response> {
  try {
    const section = path.slice(PREFIX.length) as ResumeSection;
    if (!path.startsWith(PREFIX) || !RESUME_SECTIONS.includes(section)) return Response.json({ error: "Not found." }, { status: 404 });
    const body = await postBody(req);
    if (!body) return Response.json({ error: "Method not allowed." }, { status: 405 });
    saveResumeSection(section, body.items);
    broadcast({ type: "changed", table: "profile_resume" });
    broadcast({ type: "changed", table: "resume_sources" });
    return Response.json(profileSourcesState());
  } catch (error) { return failure(error); }
}
