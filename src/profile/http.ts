import { failure, postBody } from "../preparation/http.ts";
import { PreparationError, sourcesConfig } from "../preparation/sources.ts";
import { syncProfileAnswers } from "./autofill.ts";
import { conversionAgent, type ResumeConversionService } from "./convert/service.ts";
import { isFolder } from "./evidence.ts";
import { importProfileAssets } from "./import.ts";
import { importLinkedInProfile } from "./migrate.ts";
import { profileSourcesState } from "./state.ts";
import type { ProfileSourcesState } from "./types.ts";
import { saveConvertedResume, uploadProfileFile } from "./upload.ts";
import { importPending, profileImporting, syncProfileWatch } from "./watch.ts";

type Broadcast = (event: unknown) => void;
type Write = (body: Record<string, unknown>) => Promise<ProfileSourcesState>;

/** The state, with any file still waiting for an import picked up in the background. */
function currentState(conversions?: ResumeConversionService): ProfileSourcesState {
  syncProfileWatch();
  const state = profileSourcesState();
  if (!profileImporting() && state.profileDir && state.assets.some(asset => asset.status === "pending")) void importPending(state.profileDir);
  return { ...state, importing: profileImporting() || state.assets.some(asset => asset.status === "pending"), conversion: conversions?.state ?? null };
}
async function importAgain(body: Record<string, unknown>): Promise<ProfileSourcesState> {
  const config = sourcesConfig();
  const folder = isFolder(config.profileDir);
  // Without a folder, a plain sync still fills answers from the data file; only "Import again" needs one.
  if (!folder && body.force === true) throw new PreparationError("Add a file to your profile first.", 409);
  if (folder) await importProfileAssets(config.profileDir, { force: body.force === true });
  syncProfileAnswers();
  return profileSourcesState(config);
}
/** Save a converted resume as the profile, then extract its PDF and fill answers from it, as an upload does. */
function saver(dir: string, broadcast: Broadcast) {
  return async (pdfPath: string, file: string, data: Record<string, unknown>) => {
    const saved = await saveConvertedResume(pdfPath, file, data);
    await importProfileAssets(dir);
    syncProfileWatch(); syncProfileAnswers();
    for (const table of ["applicant_answers", "resume_sources"]) broadcast({ type: "changed", table });
    return saved;
  };
}
/**
 * Import one file before answering: a LinkedIn export becomes the profile once
 * extracted; any other resume PDF starts its conversion by the agent.
 */
function upload(broadcast: Broadcast, conversions?: ResumeConversionService): Write {
  return async body => {
    const { dir, result, linkedin, convert } = await uploadProfileFile(body);
    if (convert) {
      if (!conversions) throw new PreparationError("Converting a resume needs an agent, which is not available here.", 503);
      conversions.start(convert.file, convert.bytes, conversionAgent(body), saver(dir, broadcast));
    } else if (result.status !== "replace_required") {
      await importProfileAssets(dir);
      if (linkedin) importLinkedInProfile(dir, result.file);
      syncProfileWatch(); syncProfileAnswers();
    }
    return { ...profileSourcesState(), conversion: conversions?.state ?? null, upload: result };
  };
}
/** Cancel the active conversion or clear the last one's outcome. */
function conversion(action: "cancel" | "dismiss", conversions?: ResumeConversionService): Write {
  return async () => {
    if (!conversions) throw new PreparationError("No resume is being converted.", 409);
    if (action === "cancel") await conversions.cancel();
    else conversions.dismiss();
    return { ...profileSourcesState(), conversion: conversions.state };
  };
}
function writer(path: string, broadcast: Broadcast, conversions?: ResumeConversionService): Write | null {
  switch (path) {
    case "/api/profile-sources/import": return importAgain;
    case "/api/profile-sources/upload": return upload(broadcast, conversions);
    case "/api/profile-sources/conversion/cancel": return conversion("cancel", conversions);
    case "/api/profile-sources/conversion/dismiss": return conversion("dismiss", conversions);
    default: return null;
  }
}

/**
 * GET /api/profile-sources; POST /api/profile-sources/import (`force` extracts
 * every PDF again), /api/profile-sources/upload (`{ name, base64, source?,
 * replace?, provider?, model? }`, one file per request; `source` is
 * `linkedin`, `data` or `resume`, and a resume PDF is converted by the agent
 * `provider`/`model`, the default agent when absent) and
 * /api/profile-sources/conversion/{cancel,dismiss}. Writes change the profile,
 * so they are announced as `profile_imports` changes; an upload can also
 * change the resume sources. Each also fills empty answers, announced as
 * `applicant_answers`.
 */
export async function handleProfileSources(path: string, req: Request, broadcast: Broadcast, conversions?: ResumeConversionService): Promise<Response> {
  try {
    if (path === "/api/profile-sources" && req.method === "GET") return Response.json(currentState(conversions));
    const body = await postBody(req);
    if (!body) return Response.json({ error: "Method not allowed." }, { status: 405 });
    const write = writer(path, broadcast, conversions);
    if (!write) return Response.json({ error: "Not found." }, { status: 404 });
    const state = await write(body);
    broadcast({ type: "changed", table: "profile_imports" });
    broadcast({ type: "changed", table: "applicant_answers" });
    if (path === "/api/profile-sources/upload") broadcast({ type: "changed", table: "resume_sources" });
    return Response.json(state);
  } catch (error) { return failure(error); }
}
