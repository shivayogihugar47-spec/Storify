import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Upload, FolderPlus, ChevronRight, Folder, Grid3x3, List as ListIcon, Loader2,
  Star, MoreHorizontal, Trash2, UploadCloud, Home, CheckSquare,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { formatBytes, logActivity, STORAGE_BUCKET, downloadFile } from "@/lib/storage";
import { FileActionsDialog, type FileRow } from "@/components/files/FileActionsDialog";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { FileCard, FolderCard } from "@/components/files/FileCard";
import { FolderShareDialog } from "@/components/files/FolderShareDialog";
import { FilePreview } from "@/components/files/FilePreview";
import { BulkActionBar } from "@/components/files/BulkActionBar";
import { SortFilterBar, matchesType, type SortKey, type SortDir, type TypeFilter } from "@/components/files/SortFilterBar";
import { motion, AnimatePresence } from "framer-motion";

type FolderRow = {
  id: string; name: string; parent_id: string | null; color: string | null; starred: boolean;
};

const DRAG_MIME = "application/x-storify-file-id";

export default function Drive() {
  const { user } = useAuth();
  const params = useParams<{ folderId?: string }>();
  const folderId = params.folderId ?? null;
  const [searchParams] = useSearchParams();
  const q = searchParams.get("q") ?? "";
  const tagFilter = searchParams.get("tag") ?? "";
  const nav = useNavigate();

  const [files, setFiles] = useState<FileRow[]>([]);
  const [folders, setFolders] = useState<FolderRow[]>([]);
  const [crumbs, setCrumbs] = useState<{ id: string | null; name: string }[]>([{ id: null, name: "My Drive" }]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [uploads, setUploads] = useState<{ name: string; pct: number; status: "uploading" | "done" | "error" }[]>([]);
  const [folderDialog, setFolderDialog] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameFolder, setRenameFolder] = useState<FolderRow | null>(null);
  const [renameName, setRenameName] = useState("");
  const [shareFolder, setShareFolder] = useState<FolderRow | null>(null);
  const [activeFile, setActiveFile] = useState<FileRow | null>(null);
  const [actionsTab, setActionsTab] = useState<"main" | "rename" | "tags" | "share" | "versions" | "move" | "comments">("main");
  const [previewFile, setPreviewFile] = useState<FileRow | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const dragCounter = useRef(0);

  // Selection / sort / filter
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("updated");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [moveFolders, setMoveFolders] = useState<{ id: string; name: string }[]>([]);

  // Drag-drop highlight on folder cards
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);

    let fileQ = supabase.from("files").select("*").eq("owner_id", user.id)
      .is("deleted_at", null).eq("is_vault", false);

    if (q) fileQ = fileQ.ilike("name", `%${q}%`);
    else if (tagFilter) fileQ = fileQ.contains("tags", [tagFilter]);
    else fileQ = folderId ? fileQ.eq("folder_id", folderId) : fileQ.is("folder_id", null);

    const { data: fd } = await fileQ.order("updated_at", { ascending: false });

    let folderQ = supabase.from("folders").select("*").eq("owner_id", user.id).is("deleted_at", null).neq("color", "videos-section");
    if (q || tagFilter) folderQ = folderQ.limit(0);
    else folderQ = folderId ? folderQ.eq("parent_id", folderId) : folderQ.is("parent_id", null);

    const { data: fold } = await folderQ.order("name");
    setFiles((fd ?? []) as FileRow[]); setFolders((fold ?? []) as FolderRow[]);

    const crumb: { id: string | null; name: string }[] = [{ id: null, name: "My Drive" }];
    if (folderId) {
      let cur: string | null = folderId;
      const chain: FolderRow[] = [];
      while (cur) {
        const { data } = await supabase.from("folders").select("*").eq("id", cur).maybeSingle();
        if (!data) break;
        chain.unshift(data as FolderRow); cur = data.parent_id;
      }
      chain.forEach((c) => crumb.push({ id: c.id, name: c.name }));
    }
    setCrumbs(crumb);
    setLoading(false);
  }, [user, folderId, q, tagFilter]);

  useEffect(() => { load(); }, [load]);

  // Reset selection on folder change
  useEffect(() => { setSelected(new Set()); setSelectMode(false); }, [folderId, q, tagFilter]);

  // Space-key quick preview (Drive-style). Opens the focused/selected file.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (previewFile || activeFile || folderDialog || renameFolder || bulkMoveOpen) return;
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (t?.isContentEditable) return;
      // pick first selected file, else first visible file
      const idsArr = Array.from(selected);
      const target = idsArr.length
        ? files.find((f) => f.id === idsArr[0])
        : files[0];
      if (target) {
        e.preventDefault();
        setPreviewFile(target);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [files, selected, previewFile, activeFile, folderDialog, renameFolder, bulkMoveOpen]);

  const uploadFiles = async (fileList: FileList | File[]) => {
    if (!user) return;
    const arr = Array.from(fileList);
    setUploads(arr.map((f) => ({ name: f.name, pct: 5, status: "uploading" as const })));

    for (let i = 0; i < arr.length; i++) {
      const f = arr[i];
      const update = (pct: number, status: "uploading" | "done" | "error" = "uploading") =>
        setUploads((u) => u.map((it, idx) => idx === i ? { ...it, pct, status } : it));
      try {
        const { data: existing } = await supabase.from("files").select("*")
          .eq("owner_id", user.id).eq("name", f.name)
          .eq("folder_id", folderId as never)
          .is("deleted_at", null).maybeSingle();

        const path = `${user.id}/${crypto.randomUUID()}-${f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        update(35);
        const { error: upErr } = await supabase.storage.from(STORAGE_BUCKET).upload(path, f, {
          cacheControl: "3600", upsert: false, contentType: f.type || undefined,
        });
        if (upErr) throw upErr;
        update(80);

        if (existing) {
          await supabase.from("file_versions").insert({
            owner_id: user.id, file_id: existing.id,
            version_number: existing.current_version,
            storage_path: existing.storage_path, size: existing.size,
          } as never);
          await supabase.from("files").update({
            storage_path: path, size: f.size,
            mime_type: f.type || existing.mime_type,
            current_version: existing.current_version + 1,
          }).eq("id", existing.id);
          await logActivity("new_version", "file", existing.id, { version: existing.current_version + 1 });
          toast.success(`${f.name} → v${existing.current_version + 1}`);
        } else {
          const { data: ins, error: insErr } = await supabase.from("files").insert({
            owner_id: user.id, folder_id: folderId, name: f.name,
            mime_type: f.type || null, size: f.size, storage_path: path,
          } as never).select().single();
          if (insErr) throw insErr;
          await logActivity("upload", "file", (ins as { id: string }).id, { name: f.name, size: f.size });
        }
        update(100, "done");
      } catch (e) {
        update(0, "error");
        toast.error(`${f.name}: ${(e as Error).message}`);
      }
    }
    setTimeout(() => setUploads([]), 2500);
    load();
  };

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes("Files")) {
      dragCounter.current++;
      setDragActive(true);
    }
  };
  const onDragLeave = () => {
    dragCounter.current = Math.max(0, dragCounter.current - 1);
    if (dragCounter.current === 0) setDragActive(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    setDragActive(false);
    if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
  };

  const createFolder = async () => {
    if (!user || !newFolderName.trim()) return;
    const { error } = await supabase.from("folders").insert({
      owner_id: user.id, parent_id: folderId, name: newFolderName.trim(),
    } as never);
    if (error) return toast.error(error.message);
    toast.success("Folder created");
    setNewFolderName(""); setFolderDialog(false); load();
  };

  const doRenameFolder = async () => {
    if (!renameFolder || !renameName.trim()) return;
    await supabase.from("folders").update({ name: renameName.trim() }).eq("id", renameFolder.id);
    setRenameFolder(null); load();
  };

  const trashFolder = async (f: FolderRow) => {
    if (!confirm(`Move folder "${f.name}" and its contents to trash?`)) return;
    await supabase.from("folders").update({ deleted_at: new Date().toISOString() }).eq("id", f.id);
    await supabase.from("files").update({ deleted_at: new Date().toISOString() })
      .eq("folder_id", f.id);
    toast.success("Moved to trash");
    load();
  };

  const toggleStar = async (f: FileRow) => {
    await supabase.from("files").update({ starred: !f.starred }).eq("id", f.id);
    load();
  };

  const downloadOne = async (f: FileRow) => {
    const { data } = await supabase.storage.from(STORAGE_BUCKET).download(f.storage_path);
    if (data) { downloadFile(data, f.name); toast.success(`Downloaded ${f.name}`); }
  };

  const trashOne = async (f: FileRow) => {
    if (!confirm(`Move "${f.name}" to trash?`)) return;
    await supabase.from("files").update({ deleted_at: new Date().toISOString() }).eq("id", f.id);
    toast.success("Moved to trash");
    load();
  };

  const moveOne = async (f: FileRow) => {
    if (!user) return;
    const { data } = await supabase.from("folders").select("id,name")
      .eq("owner_id", user.id).is("deleted_at", null).order("name");
    setMoveFolders(data ?? []);
    setSelected(new Set([f.id]));
    setSelectMode(true);
    setBulkMoveOpen(true);
  };

  // ===== Selection =====
  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      if (next.size === 0) setSelectMode(false);
      return next;
    });
  };

  const enterSelectMode = (id: string) => {
    setSelectMode(true);
    setSelected(new Set([id]));
  };

  const clearSelection = () => { setSelected(new Set()); setSelectMode(false); };

  const selectAll = () => {
    setSelectMode(true);
    setSelected(new Set(files.map((f) => f.id)));
  };

  // ===== Bulk actions =====
  const bulkStar = async () => {
    const ids = Array.from(selected);
    await supabase.from("files").update({ starred: true }).in("id", ids);
    toast.success(`Starred ${ids.length} file${ids.length > 1 ? "s" : ""}`);
    clearSelection(); load();
  };

  const bulkTrash = async () => {
    const ids = Array.from(selected);
    if (!confirm(`Move ${ids.length} item${ids.length > 1 ? "s" : ""} to trash?`)) return;
    await supabase.from("files").update({ deleted_at: new Date().toISOString() }).in("id", ids);
    toast.success(`Moved ${ids.length} to trash`);
    clearSelection(); load();
  };

  const bulkDownload = async () => {
    const ids = Array.from(selected);
    const targets = files.filter((f) => ids.includes(f.id));
    toast.message(`Downloading ${targets.length} file${targets.length > 1 ? "s" : ""}…`);
    for (const f of targets) {
      const { data } = await supabase.storage.from(STORAGE_BUCKET).download(f.storage_path);
      if (data) downloadFile(data, f.name);
    }
    clearSelection();
  };

  const openBulkMove = async () => {
    if (!user) return;
    const { data } = await supabase.from("folders").select("id,name")
      .eq("owner_id", user.id).is("deleted_at", null).order("name");
    setMoveFolders(data ?? []);
    setBulkMoveOpen(true);
  };

  const bulkMoveTo = async (targetFolderId: string | null) => {
    const ids = Array.from(selected);
    await supabase.from("files").update({ folder_id: targetFolderId }).in("id", ids);
    toast.success(`Moved ${ids.length} item${ids.length > 1 ? "s" : ""}`);
    setBulkMoveOpen(false); clearSelection(); load();
  };

  // ===== Drag-drop file → folder =====
  const onFileDragStart = (id: string) => (e: React.DragEvent) => {
    e.dataTransfer.setData(DRAG_MIME, id);
    e.dataTransfer.effectAllowed = "move";
  };
  const onFolderDragOver = (folderId: string) => (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropTargetId(folderId);
  };
  const onFolderDragLeave = () => setDropTargetId(null);
  const onFolderDrop = (targetFolderId: string) => async (e: React.DragEvent) => {
    e.preventDefault();
    setDropTargetId(null);
    const id = e.dataTransfer.getData(DRAG_MIME);
    if (!id) return;
    await supabase.from("files").update({ folder_id: targetFolderId }).eq("id", id);
    toast.success("Moved");
    load();
  };

  // ===== Sort/filter applied =====
  const visibleFiles = useMemo(() => {
    let arr = files.filter((f) => matchesType(f.mime_type, f.name, typeFilter));
    arr = arr.slice().sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") cmp = a.name.localeCompare(b.name);
      else if (sortKey === "size") cmp = a.size - b.size;
      else cmp = new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
      return sortDir === "asc" ? cmp : -cmp;
    });
    return arr;
  }, [files, sortKey, sortDir, typeFilter]);

  const empty = !loading && visibleFiles.length === 0 && folders.length === 0;

  const heading = useMemo(() => {
    if (q) return `Search: "${q}"`;
    if (tagFilter) return `Tag: #${tagFilter}`;
    return crumbs[crumbs.length - 1]?.name ?? "My Drive";
  }, [q, tagFilter, crumbs]);

  const totalSize = visibleFiles.reduce((a, f) => a + (f.size || 0), 0);

  // Preview prev/next within visibleFiles
  const previewIndex = previewFile ? visibleFiles.findIndex((f) => f.id === previewFile.id) : -1;
  const goPrev = () => { if (previewIndex > 0) setPreviewFile(visibleFiles[previewIndex - 1]); };
  const goNext = () => { if (previewIndex >= 0 && previewIndex < visibleFiles.length - 1) setPreviewFile(visibleFiles[previewIndex + 1]); };

  return (
    <div
      className="space-y-6 relative min-h-[80vh]"
      onDragEnter={onDragEnter}
      onDragOver={(e) => { e.preventDefault(); }}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <AnimatePresence>
        {dragActive && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-primary/5 backdrop-blur-sm flex items-center justify-center pointer-events-none p-8"
          >
            <div className="w-full h-full max-w-5xl border-2 border-dashed border-primary rounded-2xl flex items-center justify-center bg-background/60">
              <div className="text-center space-y-4">
                <div className="w-20 h-20 rounded-2xl bg-gradient-primary mx-auto flex items-center justify-center shadow-glow animate-pulse-glow">
                  <UploadCloud className="w-10 h-10 text-primary-foreground" />
                </div>
                <div className="font-display text-2xl font-bold">Drop to upload</div>
                <p className="text-sm text-muted-foreground">Files will be uploaded to <span className="font-medium text-foreground">{crumbs[crumbs.length - 1]?.name}</span></p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="rounded-lg bg-card p-4 md:p-5 shadow-soft border border-border/60">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {!q && !tagFilter && (
            <nav className="flex items-center gap-1.5 text-sm text-muted-foreground mb-2">
              <Home className="w-3.5 h-3.5" />
              {crumbs.map((c, i) => (
                <div key={c.id ?? "root"} className="flex items-center gap-1.5">
                  {i > 0 && <ChevronRight className="w-3.5 h-3.5 opacity-50" />}
                  <button
                    className={`hover:text-foreground transition-colors ${i === crumbs.length - 1 ? "text-foreground font-semibold" : ""}`}
                    onClick={() => nav(c.id ? `/drive/folder/${c.id}` : "/drive")}
                  >
                    {c.name}
                  </button>
                </div>
              ))}
            </nav>
          )}
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight">{heading}</h1>
          {!loading && (
            <p className="text-sm text-muted-foreground mt-1">
              {folders.length} {folders.length === 1 ? "folder" : "folders"} · {visibleFiles.length} {visibleFiles.length === 1 ? "file" : "files"} · {formatBytes(totalSize)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <SortFilterBar
            sortKey={sortKey} sortDir={sortDir}
            onSortChange={(k, d) => { setSortKey(k); setSortDir(d); }}
            typeFilter={typeFilter} onTypeChange={setTypeFilter}
          />
          <Button
            variant={selectMode ? "secondary" : "outline"}
            size="sm"
            onClick={() => selectMode ? clearSelection() : selectAll()}
            className="bg-card h-8"
          >
            <CheckSquare className="w-3.5 h-3.5 mr-1.5" />
            {selectMode ? "Cancel" : "Select"}
          </Button>
          <div className="flex rounded-lg border border-border bg-card p-0.5 shadow-soft">
            <Button size="sm" variant={view === "grid" ? "secondary" : "ghost"} onClick={() => setView("grid")} className="h-7 px-2">
              <Grid3x3 className="w-4 h-4" />
            </Button>
            <Button size="sm" variant={view === "list" ? "secondary" : "ghost"} onClick={() => setView("list")} className="h-7 px-2">
              <ListIcon className="w-4 h-4" />
            </Button>
          </div>
          <Button variant="outline" onClick={() => setFolderDialog(true)} size="sm" className="bg-card h-8">
            <FolderPlus className="w-4 h-4 mr-1.5" />New folder
          </Button>
          <Button onClick={() => fileInputRef.current?.click()} size="sm" className="bg-gradient-primary hover:opacity-90 shadow-glow text-primary-foreground h-8">
            <Upload className="w-4 h-4 mr-1.5" />Upload
          </Button>
          <input ref={fileInputRef} type="file" multiple className="hidden"
            onChange={(e) => e.target.files && uploadFiles(e.target.files)} />
        </div>
      </div>
      </div>

      {uploads.length > 0 && (
        <div className="panel p-4 space-y-2.5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">Uploading {uploads.length} file{uploads.length > 1 ? "s" : ""}</span>
            <span className="text-muted-foreground text-xs">
              {uploads.filter((u) => u.status === "done").length} / {uploads.length}
            </span>
          </div>
          <div className="space-y-2 max-h-40 overflow-y-auto scrollbar-thin">
            {uploads.map((u, i) => (
              <div key={i} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium">{u.name}</span>
                  <span className={`font-mono ${u.status === "error" ? "text-destructive" : u.status === "done" ? "text-success" : "text-muted-foreground"}`}>
                    {u.status === "error" ? "Failed" : u.status === "done" ? "Done" : `${u.pct}%`}
                  </span>
                </div>
                <Progress value={u.pct} className="h-1" />
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
      ) : empty ? (
        <div className="panel dotted-bg p-16 text-center space-y-4 rounded-2xl">
          <div className="w-16 h-16 rounded-2xl bg-gradient-primary mx-auto flex items-center justify-center shadow-glow">
            <UploadCloud className="w-7 h-7 text-primary-foreground" />
          </div>
          <h3 className="font-display text-xl font-semibold">{q || tagFilter ? "No matches" : "This folder is empty"}</h3>
          <p className="text-muted-foreground text-sm max-w-sm mx-auto">
            {q || tagFilter ? "Try a different query or tag." : "Drag and drop files anywhere on this page, or click Upload to get started."}
          </p>
          {!q && !tagFilter && (
            <div className="flex justify-center gap-2 pt-2">
              <Button onClick={() => fileInputRef.current?.click()} className="bg-gradient-primary text-primary-foreground">
                <Upload className="w-4 h-4 mr-2" />Choose files
              </Button>
              <Button variant="outline" onClick={() => setFolderDialog(true)}>
                <FolderPlus className="w-4 h-4 mr-2" />New folder
              </Button>
            </div>
          )}
        </div>
      ) : view === "grid" ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 md:gap-4">
          <AnimatePresence>
            {folders.map((f) => (
              <FolderCard
                key={f.id}
                name={f.name}
                color={f.color}
                onOpen={() => nav(`/drive/folder/${f.id}`)}
                onRename={(e) => { e.stopPropagation(); setRenameFolder(f); setRenameName(f.name); }}
                onTrash={(e) => { e.stopPropagation(); trashFolder(f); }}
                onShare={() => setShareFolder(f)}
                dropTarget={dropTargetId === f.id}
                onDragOver={onFolderDragOver(f.id)}
                onDragLeave={onFolderDragLeave}
                onDrop={onFolderDrop(f.id)}
              />
            ))}
            {visibleFiles.map((f) => (
              <FileCard
                key={f.id}
                file={f}
                selected={selected.has(f.id)}
                selectMode={selectMode}
                onToggleSelect={(e) => { e.stopPropagation(); toggleSelect(f.id); }}
                draggable
                onDragStart={onFileDragStart(f.id)}
                onOpen={() => setPreviewFile(f)}
                onMore={(e) => { e.stopPropagation(); setActionsTab("main"); setActiveFile(f); }}
                onStar={(e) => { e.stopPropagation(); toggleStar(f); }}
                onPreview={() => setPreviewFile(f)}
                onDownload={() => downloadOne(f)}
                onShare={() => { setActionsTab("share"); setActiveFile(f); }}
                onRename={() => { setActionsTab("rename"); setActiveFile(f); }}
                onMove={() => moveOne(f)}
                onTrash={() => trashOne(f)}
              />
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <div className="panel overflow-hidden rounded-lg">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-[11px] uppercase tracking-wider">
              <tr>
                <th className="w-10 px-3"></th>
                <th className="text-left px-4 py-3 font-semibold">Name</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Size</th>
                <th className="text-left px-4 py-3 font-semibold hidden md:table-cell">Modified</th>
                <th className="text-left px-4 py-3 font-semibold hidden lg:table-cell">Version</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {folders.map((f) => (
                <tr
                  key={f.id}
                  className={`border-t border-border hover:bg-muted/30 cursor-pointer transition-colors ${dropTargetId === f.id ? "bg-primary/10" : ""}`}
                  onClick={() => nav(`/drive/folder/${f.id}`)}
                  onDragOver={onFolderDragOver(f.id)}
                  onDragLeave={onFolderDragLeave}
                  onDrop={onFolderDrop(f.id)}
                >
                  <td></td>
                  <td className="px-4 py-3 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center">
                      <Folder className="w-4 h-4 text-primary" />
                    </div>
                    <span className="font-medium">{f.name}</span>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">—</td>
                  <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">Folder</td>
                  <td className="px-4 py-3 hidden lg:table-cell text-muted-foreground">—</td>
                  <td className="px-4 py-3">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); trashFolder(f); }}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              ))}
              {visibleFiles.map((f) => (
                <tr
                  key={f.id}
                  className={`border-t border-border hover:bg-muted/30 cursor-pointer transition-colors ${selected.has(f.id) ? "bg-primary/10" : ""}`}
                  onClick={() => selectMode ? toggleSelect(f.id) : setPreviewFile(f)}
                  draggable
                  onDragStart={onFileDragStart(f.id)}
                >
                  <td className="px-3" onClick={(e) => { e.stopPropagation(); enterSelectMode(f.id); toggleSelect(f.id); }}>
                    <div className={`w-4 h-4 rounded border-2 flex items-center justify-center ${selected.has(f.id) ? "bg-primary border-primary" : "border-border"}`}>
                      {selected.has(f.id) && <CheckSquare className="w-3 h-3 text-primary-foreground" />}
                    </div>
                  </td>
                  <td className="px-4 py-3 flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-muted/60 flex items-center justify-center">
                      <FileTypeIcon mime={f.mime_type} name={f.name} className="w-4 h-4" />
                    </div>
                    <span className="font-medium truncate">{f.name}</span>
                    {f.starred && <Star className="w-3.5 h-3.5 fill-warning text-warning shrink-0" />}
                    {f.tags.slice(0, 2).map((t) => (
                      <Badge key={t} variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">{t}</Badge>
                    ))}
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell text-muted-foreground font-mono text-xs">{formatBytes(f.size)}</td>
                  <td className="px-4 py-3 hidden md:table-cell text-muted-foreground">{new Date(f.updated_at).toLocaleDateString()}</td>
                  <td className="px-4 py-3 hidden lg:table-cell">
                    <Badge variant="outline" className="font-mono text-[11px]">v{f.current_version}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); setActionsTab("main"); setActiveFile(f); }}>
                      <MoreHorizontal className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Bulk action bar */}
      <BulkActionBar
        count={selected.size}
        onStar={bulkStar}
        onMove={openBulkMove}
        onTrash={bulkTrash}
        onDownload={bulkDownload}
        onClear={clearSelection}
      />

      {/* New folder dialog */}
      <Dialog open={folderDialog} onOpenChange={setFolderDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>New folder</DialogTitle></DialogHeader>
          <Label>Folder name</Label>
          <Input value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && createFolder()} placeholder="Untitled folder" autoFocus />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFolderDialog(false)}>Cancel</Button>
            <Button onClick={createFolder}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!renameFolder} onOpenChange={(o) => !o && setRenameFolder(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rename folder</DialogTitle></DialogHeader>
          <Input value={renameName} onChange={(e) => setRenameName(e.target.value)} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameFolder(null)}>Cancel</Button>
            <Button onClick={doRenameFolder}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk move dialog */}
      <Dialog open={bulkMoveOpen} onOpenChange={setBulkMoveOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Move {selected.size} item{selected.size > 1 ? "s" : ""}</DialogTitle></DialogHeader>
          <div className="space-y-1.5 max-h-80 overflow-y-auto scrollbar-thin">
            <button
              onClick={() => bulkMoveTo(null)}
              className="w-full flex items-center gap-2.5 p-3 rounded-lg hover:bg-muted text-left transition-colors"
            >
              <Folder className="w-4 h-4 text-primary" /> <span className="font-medium">My Drive (root)</span>
            </button>
            {moveFolders.map((f) => (
              <button key={f.id}
                onClick={() => bulkMoveTo(f.id)}
                className="w-full flex items-center gap-2.5 p-3 rounded-lg hover:bg-muted text-left transition-colors"
              >
                <Folder className="w-4 h-4 text-primary" /> <span>{f.name}</span>
              </button>
            ))}
          </div>
          <DialogFooter><Button variant="ghost" onClick={() => setBulkMoveOpen(false)}>Cancel</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <FileActionsDialog
        file={activeFile}
        open={!!activeFile}
        initialTab={actionsTab}
        onOpenChange={(o) => !o && setActiveFile(null)}
        onChanged={load}
      />

      <FilePreview
        file={previewFile}
        open={!!previewFile}
        onOpenChange={(o) => !o && setPreviewFile(null)}
        onPrev={goPrev}
        onNext={goNext}
        hasPrev={previewIndex > 0}
        hasNext={previewIndex >= 0 && previewIndex < visibleFiles.length - 1}
        onActions={() => { if (previewFile) { setActionsTab("main"); setActiveFile(previewFile); setPreviewFile(null); } }}
        onVersions={() => { if (previewFile) { setActionsTab("versions"); setActiveFile(previewFile); setPreviewFile(null); } }}
        onShare={() => { if (previewFile) { setActionsTab("share"); setActiveFile(previewFile); setPreviewFile(null); } }}
        onStar={() => { if (previewFile) { toggleStar(previewFile); setPreviewFile({ ...previewFile, starred: !previewFile.starred }); } }}
      />

      <FolderShareDialog
        folder={shareFolder}
        open={!!shareFolder}
        onOpenChange={(o) => !o && setShareFolder(null)}
      />
    </div>
  );
}
