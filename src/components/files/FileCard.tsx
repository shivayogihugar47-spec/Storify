import { memo, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Check, Folder as FolderIcon, Lock, MoreVertical, Star,
  Eye, Download, Share2, Pencil, FolderInput, Trash2, Link2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { STORAGE_BUCKET } from "@/lib/storage";
import { fileKind } from "./FileTypeIcon";
import {
  ContextMenu, ContextMenuContent, ContextMenuItem,
  ContextMenuSeparator, ContextMenuTrigger,
} from "@/components/ui/context-menu";
import type { FileRow } from "./FileActionsDialog";

const thumbCache = new Map<string, string>();

const docTheme: Record<string, { label: string; bg: string }> = {
  pdf: { label: "PDF", bg: "hsl(var(--destructive))" },
  image: { label: "IMG", bg: "hsl(var(--success))" },
  video: { label: "MP4", bg: "hsl(var(--destructive))" },
  music: { label: "MP3", bg: "hsl(var(--primary))" },
  archive: { label: "ZIP", bg: "hsl(var(--warning))" },
  text: { label: "DOC", bg: "hsl(var(--primary))" },
  file: { label: "FILE", bg: "hsl(var(--file-default))" },
};

function FileCardImpl({
  file, onOpen, onMore, onStar,
  selected = false, selectMode = false, onToggleSelect,
  draggable = false, onDragStart,
  onPreview, onDownload, onShare, onRename, onMove, onTrash,
}: {
  file: FileRow;
  onOpen: () => void;
  onMore: (e: React.MouseEvent) => void;
  onStar: (e: React.MouseEvent) => void;
  selected?: boolean;
  selectMode?: boolean;
  onToggleSelect?: (e: React.MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onPreview?: () => void;
  onDownload?: () => void;
  onShare?: () => void;
  onRename?: () => void;
  onMove?: () => void;
  onTrash?: () => void;
}) {
  const kind = fileKind(file.mime_type, file.name);
  const isImage = kind === "image";
  const [thumb, setThumb] = useState<string | null>(thumbCache.get(file.storage_path) ?? null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!isImage || thumb || visible) return;
    const el = cardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setVisible(true); io.disconnect(); } },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [isImage, thumb, visible]);

  useEffect(() => {
    if (!visible || !isImage || thumb) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.storage.from(STORAGE_BUCKET)
        .createSignedUrl(file.storage_path, 3600, { transform: { width: 480, height: 360, resize: "cover" } });
      if (!cancelled && data?.signedUrl) {
        thumbCache.set(file.storage_path, data.signedUrl);
        setThumb(data.signedUrl);
      }
    })();
    return () => { cancelled = true; };
  }, [visible, file.storage_path, isImage, thumb]);

  const ext = (file.name.split(".").pop() || docTheme[kind]?.label || "FILE").toUpperCase().slice(0, 4);
  const theme = docTheme[kind] ?? docTheme.file;
  const label = kind === "text" && ["ppt", "pptx"].includes(ext.toLowerCase()) ? "PPT" : ext || theme.label;

  const handleClick = (e: React.MouseEvent) => {
    if (selectMode && onToggleSelect) { onToggleSelect(e); return; }
    onOpen();
  };

  const handleDragStart = (e: React.DragEvent) => {
    setDragging(true);
    onDragStart?.(e);
  };
  const handleDragEnd = () => setDragging(false);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          ref={cardRef}
          draggable={draggable && !selectMode}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
        <motion.div
          layout
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          whileHover={{ y: -2 }}
          onClick={handleClick}
          onDoubleClick={(e) => { e.stopPropagation(); onPreview ? onPreview() : onOpen(); }}
          className={`group relative cursor-pointer overflow-hidden rounded-xl border bg-card transition-all
            ${selected ? "border-primary ring-2 ring-primary/30 shadow-elegant"
                       : "border-border hover:border-primary/40 hover:shadow-elegant"}
            ${dragging ? "opacity-60 scale-[0.98]" : ""}`}
        >
          <div className="relative flex aspect-[1.22/1] items-center justify-center bg-surface-2 overflow-hidden">
            {isImage && thumb ? (
              <img src={thumb} alt={file.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
            ) : (
              <DocumentGlyph label={label} color={theme.bg} />
            )}

            {(selectMode || selected) && onToggleSelect && (
              <button
                onClick={(e) => { e.stopPropagation(); onToggleSelect(e); }}
                className={`absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border shadow-soft transition-all ${
                  selected ? "border-primary bg-primary text-primary-foreground scale-100"
                           : "border-border bg-card/95 text-muted-foreground scale-90 opacity-0 group-hover:opacity-100 group-hover:scale-100"
                }`}
                aria-label={selected ? "Deselect" : "Select"}
              >
                <Check className="h-4 w-4" />
              </button>
            )}

            {!selectMode && !selected && onToggleSelect && (
              <button
                onClick={(e) => { e.stopPropagation(); onToggleSelect(e); }}
                className="absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card/95 text-muted-foreground shadow-soft opacity-0 group-hover:opacity-100 transition-opacity"
                aria-label="Select"
              >
                <Check className="h-4 w-4" />
              </button>
            )}

            {!selectMode && file.is_vault && (
              <div className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md bg-card/95 text-primary shadow-soft">
                <Lock className="h-3.5 w-3.5" />
              </div>
            )}
          </div>

          <div className="px-3 py-2.5">
            <div className="truncate text-sm font-semibold text-foreground" title={file.name}>{file.name}</div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{formatCardDate(file.updated_at)}</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={(e) => { e.stopPropagation(); onStar(e); }}
                  className={`transition-colors ${file.starred ? "text-warning" : "text-muted-foreground hover:text-warning"}`}
                  aria-label="Star file"
                >
                  <Star className={`h-3.5 w-3.5 ${file.starred ? "fill-warning" : ""}`} />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onMore(e); }}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="More options"
                >
                  <MoreVertical className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </motion.div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onClick={() => (onPreview ? onPreview() : onOpen())}>
          <Eye className="mr-2 h-4 w-4" /> Preview
        </ContextMenuItem>
        {onDownload && (
          <ContextMenuItem onClick={onDownload}>
            <Download className="mr-2 h-4 w-4" /> Download
          </ContextMenuItem>
        )}
        {onShare && (
          <ContextMenuItem onClick={onShare}>
            <Share2 className="mr-2 h-4 w-4" /> Share
          </ContextMenuItem>
        )}
        <ContextMenuItem onClick={(e) => onStar(e as unknown as React.MouseEvent)}>
          <Star className={`mr-2 h-4 w-4 ${file.starred ? "fill-warning text-warning" : ""}`} />
          {file.starred ? "Unstar" : "Star"}
        </ContextMenuItem>
        <ContextMenuSeparator />
        {onRename && (
          <ContextMenuItem onClick={onRename}>
            <Pencil className="mr-2 h-4 w-4" /> Rename
          </ContextMenuItem>
        )}
        {onMove && (
          <ContextMenuItem onClick={onMove}>
            <FolderInput className="mr-2 h-4 w-4" /> Move to…
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        {onTrash && (
          <ContextMenuItem onClick={onTrash} className="text-destructive focus:text-destructive">
            <Trash2 className="mr-2 h-4 w-4" /> Move to trash
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export const FileCard = memo(FileCardImpl);

function FolderCardImpl({
  name, count, color, onOpen, onRename, onTrash, onShare,
  selected = false, selectMode = false, onToggleSelect,
  dropTarget = false, onDragOver, onDragLeave, onDrop,
}: {
  name: string;
  count?: number;
  color?: string | null;
  onOpen: () => void;
  onRename: (e: React.MouseEvent) => void;
  onTrash?: (e: React.MouseEvent) => void;
  onShare?: () => void;
  selected?: boolean;
  selectMode?: boolean;
  onToggleSelect?: (e: React.MouseEvent) => void;
  dropTarget?: boolean;
  onDragOver?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
}) {
  const accent = color || "hsl(var(--primary))";

  const handleClick = (e: React.MouseEvent) => {
    if (selectMode && onToggleSelect) { onToggleSelect(e); return; }
    onOpen();
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <motion.div
          layout
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          whileHover={{ y: -2 }}
          onClick={handleClick}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          className={`group relative cursor-pointer overflow-hidden rounded-xl border bg-card transition-all
            ${dropTarget ? "border-primary ring-2 ring-primary/40 shadow-elegant scale-[1.01]"
              : selected ? "border-primary ring-2 ring-primary/30 shadow-elegant"
              : "border-border hover:border-primary/40 hover:shadow-elegant"}`}
        >
          <div className="relative flex aspect-[1.22/1] items-center justify-center bg-surface-2 overflow-hidden">
            <div className="relative transition-transform duration-300 group-hover:scale-[1.04]">
              <div className="absolute -top-3 left-3 h-4 w-16 rounded-t-md" style={{ background: accent }} />
              <div className="relative flex h-24 w-32 items-center justify-center rounded-lg shadow-soft" style={{ background: accent }}>
                <FolderIcon className="h-10 w-10 text-primary-foreground" strokeWidth={1.75} />
              </div>
            </div>

            {(selectMode || selected) && onToggleSelect && (
              <button
                onClick={(e) => { e.stopPropagation(); onToggleSelect(e); }}
                className={`absolute left-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-md border shadow-soft ${
                  selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card/95 text-muted-foreground"
                }`}
                aria-label={selected ? "Deselect" : "Select"}
              >
                <Check className="h-4 w-4" />
              </button>
            )}

            {dropTarget && (
              <div className="absolute inset-0 flex items-center justify-center bg-primary/15 backdrop-blur-sm">
                <div className="rounded-md bg-card px-3 py-1 text-xs font-semibold text-primary shadow-soft">Drop files</div>
              </div>
            )}
          </div>

          <div className="px-3 py-2.5">
            <div className="truncate text-sm font-semibold text-foreground" title={name}>{name}</div>
            <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{typeof count === "number" ? `${count} items` : "Folder"}</span>
              <button onClick={(e) => { e.stopPropagation(); onRename(e); }} className="text-muted-foreground hover:text-foreground" aria-label="Folder options">
                <MoreVertical className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </motion.div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onClick={onOpen}>
          <FolderIcon className="mr-2 h-4 w-4" /> Open
        </ContextMenuItem>
        {onShare && (
          <ContextMenuItem onClick={onShare}>
            <Link2 className="mr-2 h-4 w-4" /> Share folder
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={(e) => onRename(e as unknown as React.MouseEvent)}>
          <Pencil className="mr-2 h-4 w-4" /> Rename
        </ContextMenuItem>
        {onTrash && (
          <ContextMenuItem onClick={(e) => onTrash(e as unknown as React.MouseEvent)} className="text-destructive focus:text-destructive">
            <Trash2 className="mr-2 h-4 w-4" /> Move to trash
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export const FolderCard = memo(FolderCardImpl);

function DocumentGlyph({ label, color }: { label: string; color: string }) {
  return (
    <div className="relative h-24 w-[4.7rem] rounded-lg shadow-elegant overflow-hidden" style={{ background: color }}>
      {/* folded corner */}
      <div className="absolute right-0 top-0 h-0 w-0 border-l-[1.4rem] border-b-[1.4rem] border-l-transparent border-b-card" />
      <div className="absolute right-0 top-0 h-[1.4rem] w-[1.4rem] bg-gradient-to-br from-black/20 to-transparent" />
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center font-display text-xl font-black tracking-wide text-primary-foreground drop-shadow-sm">
        {label}
      </div>
    </div>
  );
}

function formatCardDate(iso: string): string {
  const d = new Date(iso);
  const month = `${d.getMonth() + 1}`.padStart(2, "0");
  return `${month}/${d.getFullYear()}`;
}
