import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Document, Page, pdfjs } from "react-pdf"
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url"
import "react-pdf/dist/Page/TextLayer.css"
import "react-pdf/dist/Page/AnnotationLayer.css"
import { Button } from "@/components/ui/button"
import { ChevronLeft, ChevronRight, Download, Minus, Plus } from "lucide-react"
import { Empty, Panel } from "@/components/workspace-ui"
import type { PdfArtifact } from "@/lib/preparation"
import { cn } from "@/lib/utils"
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
const pdfAssets = new URL("./pdfjs/", document.baseURI).href
const pdfOptions = { cMapUrl: `${pdfAssets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${pdfAssets}standard_fonts/`, wasmUrl: `${pdfAssets}wasm/` }
/**
 * @param fill The viewer takes its container's height instead of a fixed one.
 * @param download False hides its download button, when the page already has one.
 * @param actions Extra header buttons, shown before the download button.
 * @param leading A control shown before the title, on the left of the header.
 * @param warnings False hides the PDF's layout and ATS warnings under the viewer.
 */
export function PdfViewer({ title, artifact, fill, download = true, actions, leading, warnings = true }: { title: string; artifact?: PdfArtifact | null; fill?: boolean; download?: boolean; actions?: ReactNode; leading?: ReactNode; warnings?: boolean }) {
  const [bytes, setBytes] = useState<Uint8Array>()
  const [error, setError] = useState("")
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [width, setWidth] = useState(400)
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!container.current) return
    const observer = new ResizeObserver(entries => { const w = entries[0]?.contentRect.width; if (w) setWidth(Math.max(200, w - 20)) })
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  const artifactId = artifact?.id
  useEffect(() => {
    let active = true
    setBytes(undefined); setError(""); setPage(1); setPages(0)
    if (artifactId) window.desktop?.readPdf(artifactId).then(buffer => { if (active) setBytes(new Uint8Array(buffer)) }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [artifactId])
  const file = useMemo(() => bytes ? { data: bytes } : undefined, [bytes])
  return <Panel fill={fill} title={title} leading={leading} action={(actions || (artifact && download)) && <div className="flex items-center gap-2">
    {actions}
    {artifact && download && <Button size="icon-sm" variant="outline" aria-label={`Download ${title}`} title="Download PDF" onClick={() => void window.desktop?.savePdf(artifact.id).catch(e => setError(e.message))}><Download /></Button>}
  </div>}>
    {artifact && <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
      <Button variant="ghost" size="icon-sm" aria-label="Previous page" title="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)}><ChevronLeft /></Button>
      <span>{page} / {pages || artifact.pages}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Next page" title="Next page" disabled={page >= (pages || artifact.pages)} onClick={() => setPage(p => p + 1)}><ChevronRight /></Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Zoom out ${title}`} onClick={() => setZoom(z => Math.max(0.5, z - 0.1))}><Minus /></Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Zoom in ${title}`} onClick={() => setZoom(z => Math.min(2, z + 0.1))}><Plus /></Button>
      <Button variant="ghost" size="sm" onClick={() => setZoom(1)}>Fit width</Button>
    </div>}
    {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
    {/* The scroller is absolutely positioned, so a zoomed page never widens the layout around it:
        otherwise the wider column would be measured again and the zoom would grow without end.
        Keep the measured width fixed when zoom adds/removes vertical overflow, too:
        otherwise the scrollbar can repeatedly resize and cancel the PDF render. */}
    <div className={cn("relative min-w-0 rounded-lg border bg-muted/30", fill ? "min-h-80 flex-1" : "h-[580px]")}>
      <div ref={container} className="absolute inset-0 overflow-auto [scrollbar-gutter:stable] p-2">
        {!artifact ? <Empty title="No PDF yet" description="Generate a resume or update the base preview to see it here." /> : !file ? <p role="status" className="p-4 text-sm">Loading PDF…</p> : <Document file={file} options={pdfOptions} suspense={false} onLoadSuccess={({ numPages }) => setPages(numPages)} onLoadError={e => setError(e.message)} loading={<p className="p-4 text-sm">Loading PDF…</p>}><Page className="mx-auto w-fit" pageNumber={page} width={Math.floor(width * zoom)} onRenderError={e => setError(e.message)} /></Document>}
      </div>
    </div>
    {warnings && !!artifact?.warnings.length && <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted-foreground">{artifact.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
  </Panel>
}
