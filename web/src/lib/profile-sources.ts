import { useEffect } from "react"
import { request, subscribe, useApi } from "./api"
import type { ProfileAssetState, ProfileSourceChoice, ProfileSourcesState, UploadResult } from "../../../src/profile/types"
export type { ProfileAssetState, ProfileSourceChoice, ProfileSourcesState, ResumeConversion, UploadResult } from "../../../src/profile/types"

export const PROFILE_SOURCES_PATH = "profile-sources"
export const KIND_LABELS: Record<NonNullable<ProfileAssetState["kind"]> | "pending", string> = { data: "Data file", linkedin: "LinkedIn export", resume: "Resume PDF", reference: "Reference resume", pending: "PDF" }
export const STATUS_LABELS: Record<ProfileAssetState["status"], string> = { imported: "Imported", pending: "Not imported yet", failed: "Could not be read" }

/** The profile folder's state; it also refreshes when the resume sources are saved. */
export function useProfileSources() {
  const api = useApi<ProfileSourcesState>(PROFILE_SOURCES_PATH)
  const { refresh } = api
  useEffect(() => subscribe(event => { if (event.type === "resume-sources-changed") refresh() }), [refresh])
  return api
}

/**
 * The three sources a profile is imported from: what each accepts and how
 * the drop zone describes it. A resume PDF of any layout is converted by the
 * default agent.
 */
export const SOURCE_CHOICES: Record<ProfileSourceChoice, { label: string; accept: string; pattern: RegExp; hint: string; invalid: string }> = {
  linkedin: { label: "LinkedIn PDF", accept: ".pdf,application/pdf", pattern: /\.pdf$/i, hint: "Your LinkedIn profile → More → Save to PDF", invalid: "Choose your LinkedIn PDF." },
  data: { label: "Resume data", accept: ".json,application/json", pattern: /\.json$/i, hint: "A resume data file (.json)", invalid: "Choose a .json resume data file." },
  resume: { label: "Resume PDF", accept: ".pdf,application/pdf", pattern: /\.pdf$/i, hint: "Any resume as a PDF; your default agent copies it into your profile", invalid: "Choose your resume as a PDF." },
}
function base64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(",") + 1))
    reader.onerror = () => reject(reader.error ?? new Error("The file could not be read."))
    reader.readAsDataURL(file)
  })
}
/** The agent a resume PDF is converted with: the default agent of Agent › Setup. */
export interface UploadAgent { provider?: string; model?: string }
/**
 * Import one file as the profile from the chosen `source`; `replace` confirms
 * replacing the file the profile is built from. A resume PDF is converted by `agent`.
 */
export async function uploadProfileFile(file: File, source: ProfileSourceChoice, { replace = false, agent }: { replace?: boolean; agent?: UploadAgent } = {}) {
  const chosen = source === "resume" ? { ...(agent?.provider && { provider: agent.provider }), ...(agent?.model && { model: agent.model }) } : {}
  return request<ProfileSourcesState & { upload: UploadResult }>("profile-sources/upload", { name: file.name, base64: await base64(file), source, ...(replace && { replace: true }), ...chosen })
}
/** Stop converting a resume; the profile stays as it was. */
export const cancelConversion = () => request<ProfileSourcesState>("profile-sources/conversion/cancel", {})
/** Clear the outcome of the last conversion. */
export const dismissConversion = () => request<ProfileSourcesState>("profile-sources/conversion/dismiss", {})
