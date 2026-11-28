import { lazy, Suspense, useState } from "react"
import { PanelLeftClose, PanelLeftOpen } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ResumeSources } from "@/components/resume-sources"
import { Empty, LoadState, Panel } from "@/components/workspace-ui"
import { useApi } from "@/lib/api"
import type { SourcesState } from "@/lib/preparation"
import { resumeHref } from "@/lib/variants"
import { cn } from "@/lib/utils"
const LatexCodeEditor = lazy(() => import("@/components/latex-code-editor").then(module => ({ default: module.LatexCodeEditor })))

/** Id of the base resume in the Resumes routes; saved variants use generated ids. */
export const BASE_RESUME_ID = "base"

/**
 * The default resume in the Resumes grid. It is never tailored or scored:
 * every tailored resume is generated from it as a new variant.
 */
export function BaseResumeTile() {
  const api = useApi<SourcesState>("resume-sources")
  const source = api.data?.source
  const detail = !api.data ? "Loading…" : source ? `Built from ${source.file}` : "Upload your profile to start"
  return <a href={resumeHref(BASE_RESUME_ID)} aria-label="Base resume (default)"
    className="group flex w-full min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-left outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring">
    <div className="relative rounded-lg bg-accent/30 py-4">
      <div aria-hidden className="relative mx-auto flex h-32 w-24 flex-col items-center gap-2 rounded-sm bg-muted px-3 pt-4 shadow-sm transition-transform group-hover:-rotate-2">
        <span className="h-2 w-12 self-start rounded bg-muted-foreground/30" />
        {[10, 14, 12, 16, 11, 13].map((width, i) => <span key={i} className="h-1.5 self-start rounded bg-muted-foreground/20" style={{ width: `${width * 4}px` }} />)}
      </div>
      <span className="absolute right-2 top-2"><Badge>Default</Badge></span>
    </div>
    <div className="min-w-0 space-y-2">
      <h3 className="truncate text-sm font-medium">Base resume</h3>
      <p className="truncate text-xs text-muted-foreground" title={detail}>{detail}</p>
      <p className="text-xs text-muted-foreground">Generated from your profile: tailored resumes are new variants.</p>
    </div>
  </a>
}

function LatexView() {
  const latex = useApi<{ file: string; text: string }>("resume-sources/latex")
  return <>
    <LoadState {...latex} retry={latex.refresh} />
    {latex.data && <Suspense fallback={<p role="status">Loading editor…</p>}><LatexCodeEditor label={`${latex.data.file} (read-only)`} value={latex.data.text} onChange={() => {}} readOnly /></Suspense>}
  </>
}
/** The generated LaTeX, read-only: the profile is what changes it. */
function BaseLatex() {
  const sources = useApi<SourcesState>("resume-sources")
  if (sources.data && !sources.data.source) return <Panel title="Generated LaTeX"><Empty title="No LaTeX yet" description="It appears once your profile has resume data or a LinkedIn PDF." /></Panel>
  return <div className="h-[85dvh] min-h-0 xl:h-auto xl:flex-1"><LatexView /></div>
}

/**
 * The base resume's page: its PDF, with the read-only generated LaTeX hidden
 * until asked for; then it takes 40% on the left and the PDF the other 60%.
 */
export function BaseResumeDetail() {
  const [showCode, setShowCode] = useState(false)
  const toggle = <Button type="button" size="icon-sm" variant={showCode ? "secondary" : "outline"} aria-pressed={showCode}
    aria-label={showCode ? "Hide LaTeX" : "Show LaTeX"} title={showCode ? "Hide LaTeX" : "Show LaTeX"} onClick={() => setShowCode(open => !open)}>{showCode ? <PanelLeftClose /> : <PanelLeftOpen />}</Button>
  return <div className={cn("grid gap-4 xl:min-h-0 xl:flex-1", showCode && "xl:grid-cols-[2fr_3fr]")}>
    <ResumeSources friendly fill leading={toggle}>{showCode && <BaseLatex />}</ResumeSources>
  </div>
}
