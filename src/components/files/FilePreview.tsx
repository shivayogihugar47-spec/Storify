import { useEffect, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { STORAGE_BUCKET, formatBytes, downloadFile } from "@/lib/storage";
import {
  Download, ExternalLink, ZoomIn, ZoomOut, Maximize2, X, Loader2, RotateCw,
  ChevronLeft, ChevronRight, Settings2, History, Share2, Star, Eye,
} from "lucide-react";
import { FileTypeIcon } from "./FileTypeIcon";
import type { FileRow } from "./FileActionsDialog";
import { toast } from "sonner";

const TEXT_EXT = ["md","txt","log","json","csv","js","ts","tsx","jsx","py","html","css","yaml","yml","xml","sql","sh","go","rs","java","c","cpp","h","rb","php","toml","ini","env"];

export function FilePreview({
  file, open, onOpenChange, onActions, onVersions, onShare, onStar,
  onPrev, onNext, hasPrev, hasNext,
}: {
  file: FileRow | null;
  open: boolean;
  onOpenChange: (b: boolean) => void;
  onActions?: () => void;
  onVersions?: () => void;
  onShare?: () => void;
  onStar?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotate, setRotate] = useState(0);

  useEffect(() => {
    if (!open || !file) { setUrl(null); setTextContent(null); setZoom(1); setRotate(0); return; }
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(file.storage_path, 600);
      if (!cancelled && !error && data) {
        setUrl(data.signedUrl);
        const ext = (file.name.split(".").pop() || "").toLowerCase();
        const isText = file.mime_type?.startsWith("text/") || TEXT_EXT.includes(ext);
        if (isText && file.size < 1_500_000) {
          try {
            const r = await fetch(data.signedUrl);
            const t = await r.text();
            if (!cancelled) setTextContent(t);
          } catch { /* ignore */ }
        }
        await supabase.from("files").update({ last_accessed_at: new Date().toISOString() }).eq("id", file.id);
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [open, file]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && hasNext) onNext?.();
      else if (e.key === "ArrowLeft" && hasPrev) onPrev?.();
      else if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, hasPrev, hasNext, onPrev, onNext, onOpenChange]);

  if (!file) return null;
  const m = file.mime_type || "";
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  const isImage = m.startsWith("image/");
  const isVideo = m.startsWith("video/");
  const isAudio = m.startsWith("audio/");
  const isPdf = m === "application/pdf" || ext === "pdf";
  const OFFICE_EXTS = ["doc","docx","ppt","pptx","xls","xlsx","odt","ods","odp"];
  const isOffice = OFFICE_EXTS.includes(ext);

  const dl = async () => {
    const { data } = await supabase.storage.from(STORAGE_BUCKET).download(file.storage_path);
    if (data) downloadFile(data, file.name);
    else toast.error("Download failed");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 max-w-[1100px] w-[100vw] sm:w-[95vw] h-[100dvh] sm:h-[88vh] sm:max-h-[88vh] gap-0 overflow-hidden bg-card border-border flex flex-col rounded-none sm:rounded-lg [&>button]:hidden">
        {/* Header */}
        <header className="flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3 border-b border-border bg-card shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <FileTypeIcon mime={file.mime_type} name={file.name} className="w-8 h-8 sm:w-9 sm:h-9 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium truncate text-sm sm:text-base">{file.name}</div>
              <div className="text-[11px] sm:text-xs text-muted-foreground flex items-center gap-1.5 sm:gap-2">
                <span>{formatBytes(file.size)}</span>
                <span>·</span>
                <span className="font-mono">v{file.current_version}</span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">{new Date(file.updated_at).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {isImage && (
              <>
                <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}>
                  <ZoomOut className="w-4 h-4" />
                </Button>
                <span className="hidden sm:inline text-xs font-mono w-10 text-center">{Math.round(zoom * 100)}%</span>
                <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={() => setZoom((z) => Math.min(4, z + 0.25))}>
                  <ZoomIn className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={() => setRotate((r) => (r + 90) % 360)} title="Rotate">
                  <RotateCw className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={() => { setZoom(1); setRotate(0); }}>
                  <Maximize2 className="w-4 h-4" />
                </Button>
                <div className="hidden sm:block w-px h-5 bg-border mx-1" />
              </>
            )}
            {onStar && (
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onStar} title="Star">
                <Star className={`w-4 h-4 ${file.starred ? "fill-warning text-warning" : ""}`} />
              </Button>
            )}
            {onShare && (
              <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={onShare} title="Share">
                <Share2 className="w-4 h-4" />
              </Button>
            )}
            {onVersions && (
              <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={onVersions} title="Versions">
                <History className="w-4 h-4" />
              </Button>
            )}
            {onActions && (
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onActions} title="More">
                <Settings2 className="w-4 h-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={dl} title="Download">
              <Download className="w-4 h-4" />
            </Button>
            {url && (
              <Button variant="ghost" size="icon" className="hidden sm:inline-flex h-8 w-8" onClick={() => window.open(url, "_blank")} title="Open in new tab">
                <ExternalLink className="w-4 h-4" />
              </Button>
            )}
            <div className="w-px h-5 bg-border mx-0.5 sm:mx-1" />
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onOpenChange(false)}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto bg-surface-2 scrollbar-thin relative">
          {/* Prev/Next chevrons */}
          {hasPrev && (
            <button
              onClick={onPrev}
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-card/95 backdrop-blur ring-1 ring-border shadow-elegant items-center justify-center hover:bg-card transition-colors"
              aria-label="Previous"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          {hasNext && (
            <button
              onClick={onNext}
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-card/95 backdrop-blur ring-1 ring-border shadow-elegant items-center justify-center hover:bg-card transition-colors"
              aria-label="Next"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {loading && (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          )}
          {!loading && url && (
            <>
              {isImage && (
                <div className="min-h-full flex items-center justify-center p-6">
                  <img
                    src={url}
                    alt={file.name}
                    style={{ transform: `scale(${zoom}) rotate(${rotate}deg)`, transformOrigin: "center center" }}
                    className="max-w-full max-h-[75vh] rounded-lg shadow-elegant transition-transform"
                  />
                </div>
              )}
              {isVideo && (
                <div className="h-full flex items-center justify-center p-6 bg-black">
                  <video src={url} controls className="max-w-full max-h-full rounded-lg" />
                </div>
              )}
              {isAudio && (
                <div className="h-full flex flex-col items-center justify-center p-10 gap-6">
                  <div className="w-32 h-32 rounded-2xl bg-gradient-primary flex items-center justify-center shadow-elegant">
                    <FileTypeIcon mime={file.mime_type} name={file.name} className="w-16 h-16 text-primary-foreground" />
                  </div>
                  <audio src={url} controls className="w-full max-w-md" />
                </div>
              )}
              {isPdf && (
                <object data={`${url}#toolbar=1&navpanes=0&view=FitH`} type="application/pdf" className="w-full h-full bg-white">
                  <iframe
                    src={`https://docs.google.com/viewer?url=${encodeURIComponent(url)}&embedded=true`}
                    title={file.name}
                    className="w-full h-full bg-white"
                  />
                </object>
              )}
              {isOffice && (
                <iframe
                  src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`}
                  title={file.name}
                  className="w-full h-full bg-white"
                  allowFullScreen
                />
              )}
              {textContent !== null && !isImage && !isVideo && !isAudio && !isPdf && !isOffice && (
                <pre className="p-6 font-mono text-xs leading-relaxed text-foreground whitespace-pre-wrap break-words bg-card m-4 rounded-lg border border-border">
                  {textContent}
                </pre>
              )}
              {!isImage && !isVideo && !isAudio && !isPdf && !isOffice && textContent === null && (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-center px-6">
                  <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
                    <Eye className="w-7 h-7 text-muted-foreground" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display font-semibold">Preview unavailable</h3>
                    <p className="text-sm text-muted-foreground max-w-xs">
                      This file type can't be previewed in the browser. Download it to view.
                    </p>
                  </div>
                  <Button onClick={dl}><Download className="w-4 h-4 mr-2" />Download file</Button>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
