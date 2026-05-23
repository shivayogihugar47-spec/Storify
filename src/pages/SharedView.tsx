import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Cloud, Download, Lock, Loader2, Eye, UploadCloud, FileUp, Check, AlertCircle } from "lucide-react";
import { formatBytes } from "@/lib/storage";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { toast } from "sonner";

type Caps = {
  canView: boolean;
  canDownload: boolean;
  canUpload: boolean;
  canDelete: boolean;
  isUploadOnly: boolean;
};

type Resolved =
  | {
      type: "file";
      file: { id: string; name: string; size: number; mime_type: string | null };
      url: string;
      permission: string;
      caps: Caps;
    }
  | {
      type: "folder";
      folder: { id: string; name: string };
      files: { id: string; name: string; size: number; mime_type: string | null; url: string; created_at?: string }[];
      permission: string;
      caps: Caps;
    };

type UploadItem = { name: string; pct: number; status: "uploading" | "done" | "error"; error?: string };

const PROJECT_ID = import.meta.env.VITE_SUPABASE_PROJECT_ID;
const FN_URL = `https://${PROJECT_ID}.supabase.co/functions/v1/share-resolve`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const PERM_LABEL: Record<string, string> = {
  view: "Viewer",
  download: "Downloader",
  upload: "Uploader",
  contribute: "Contributor",
  edit: "Editor",
};

export default function SharedView() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Resolved | null>(null);
  const [needPassword, setNeedPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const dragCounter = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchLink = async (pwd?: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data: r, error: err } = await supabase.functions.invoke("share-resolve", {
        body: { token, password: pwd },
      });
      if (err) {
        const ctx = (err as { context?: { requiresPassword?: boolean; error?: string } }).context;
        if (ctx?.requiresPassword) {
          setNeedPassword(true);
          setError(ctx.error ?? null);
        } else setError(err.message || "Failed to load");
      } else if (r?.requiresPassword) {
        setNeedPassword(true);
      } else if (r?.error) {
        setError(r.error);
      } else {
        setData(r as Resolved);
        setNeedPassword(false);
      }
    } catch (e) {
      setError((e as Error).message);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (token) fetchLink();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const trackDownload = (pwd?: string) => {
    supabase.functions.invoke("share-resolve", {
      body: { token, password: pwd, action: "download" },
    }).catch(() => { /* silent */ });
  };

  const uploadOne = async (file: File, idx: number) => {
    const form = new FormData();
    form.append("token", token!);
    form.append("action", "upload");
    if (password) form.append("password", password);
    form.append("file", file);

    try {
      const xhr = new XMLHttpRequest();
      const promise = new Promise<{ ok: boolean; error?: string }>((resolve) => {
        xhr.open("POST", FN_URL, true);
        // Edge function needs apikey + a Bearer (anon is fine for public links)
        xhr.setRequestHeader("apikey", ANON_KEY);
        xhr.setRequestHeader("Authorization", `Bearer ${ANON_KEY}`);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            const pct = Math.round((e.loaded / e.total) * 100);
            setUploads((arr) => arr.map((u, i) => (i === idx ? { ...u, pct } : u)));
          }
        };
        xhr.onload = () => {
          try {
            const body = JSON.parse(xhr.responseText || "{}");
            if (xhr.status >= 200 && xhr.status < 300 && body.ok) resolve({ ok: true });
            else resolve({ ok: false, error: body.error || `HTTP ${xhr.status}` });
          } catch {
            resolve({ ok: false, error: `HTTP ${xhr.status}` });
          }
        };
        xhr.onerror = () => resolve({ ok: false, error: "Network error" });
        xhr.send(form);
      });

      const result = await promise;
      if (result.ok) {
        setUploads((arr) => arr.map((u, i) => (i === idx ? { ...u, pct: 100, status: "done" } : u)));
      } else {
        setUploads((arr) => arr.map((u, i) => (i === idx ? { ...u, status: "error", error: result.error } : u)));
        toast.error(`${file.name}: ${result.error}`);
      }
    } catch (e) {
      const msg = (e as Error).message;
      setUploads((arr) => arr.map((u, i) => (i === idx ? { ...u, status: "error", error: msg } : u)));
    }
  };

  const handleFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (!list.length) return;
    const startIdx = uploads.length;
    setUploads((arr) => [...arr, ...list.map((f) => ({ name: f.name, pct: 0, status: "uploading" as const }))]);
    await Promise.all(list.map((f, i) => uploadOne(f, startIdx + i)));
    toast.success(`${list.length} file${list.length === 1 ? "" : "s"} uploaded`);
    // refresh listing if folder & we can view
    if (data?.type === "folder" && data.caps.canView) {
      fetchLink(password);
    }
  };

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current++;
    if (e.dataTransfer.types.includes("Files")) setDragActive(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current--;
    if (dragCounter.current <= 0) setDragActive(false);
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounter.current = 0;
    setDragActive(false);
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
  };

  const canDownload = data?.caps?.canDownload;
  const canUpload = data?.type === "folder" && data?.caps?.canUpload;

  return (
    <div className="min-h-screen bg-background" onDragEnter={canUpload ? onDragEnter : undefined}>
      <header className="border-b border-border p-4 flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-gradient-primary flex items-center justify-center shadow-glow">
          <Cloud className="w-5 h-5 text-primary-foreground" />
        </div>
        <div className="font-display font-bold">Vault</div>
        {data && (
          <Badge variant="secondary" className="ml-2 capitalize text-[10px]">
            {PERM_LABEL[data.permission] || data.permission}
          </Badge>
        )}
        <div className="text-xs text-muted-foreground ml-auto inline-flex items-center gap-1">
          <Eye className="w-3 h-3" /> Shared with you
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-6 relative">
        {/* Drag overlay */}
        {canUpload && dragActive && (
          <div
            className="fixed inset-0 z-50 bg-primary/10 backdrop-blur-sm flex items-center justify-center pointer-events-none"
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <div className="rounded-2xl border-2 border-dashed border-primary bg-card p-10 text-center shadow-elegant">
              <UploadCloud className="w-12 h-12 mx-auto text-primary mb-2" />
              <div className="font-display font-bold text-lg">Drop to upload</div>
            </div>
          </div>
        )}
        {/* Invisible full-area drop catcher */}
        {canUpload && dragActive && (
          <div className="fixed inset-0 z-40" onDragOver={(e) => e.preventDefault()} onDragLeave={onDragLeave} onDrop={onDrop} />
        )}

        {loading ? (
          <div className="flex justify-center p-20"><Loader2 className="w-6 h-6 animate-spin text-primary" /></div>
        ) : needPassword ? (
          <Card className="glass p-8 max-w-md mx-auto space-y-4">
            <div className="flex items-center gap-2"><Lock className="w-5 h-5 text-primary" /><h2 className="font-display font-bold">Password required</h2></div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <form onSubmit={(e) => { e.preventDefault(); fetchLink(password); }} className="space-y-3">
              <Label>Password</Label>
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
              <Button type="submit" className="w-full bg-gradient-primary shadow-glow">Unlock</Button>
            </form>
          </Card>
        ) : error ? (
          <Card className="glass p-10 text-center">
            <p className="text-destructive font-medium">{error}</p>
          </Card>
        ) : data?.type === "file" ? (
          <Card className="glass p-8 space-y-5">
            <div className="flex items-center gap-3">
              <FileTypeIcon mime={data.file.mime_type} name={data.file.name} className="w-12 h-12" />
              <div>
                <h1 className="font-display text-xl font-bold">{data.file.name}</h1>
                <p className="text-sm text-muted-foreground">{formatBytes(data.file.size)}</p>
              </div>
            </div>
            <div className="rounded-lg overflow-hidden bg-black/30 max-h-[60vh]">
              {data.file.mime_type?.startsWith("image/") && <img src={data.url} alt={data.file.name} className="w-full" />}
              {data.file.mime_type?.startsWith("video/") && <video src={data.url} controls className="w-full" />}
              {data.file.mime_type?.startsWith("audio/") && <div className="p-6"><audio src={data.url} controls className="w-full" /></div>}
              {data.file.mime_type === "application/pdf" && <iframe src={data.url} className="w-full h-[60vh] bg-white" title={data.file.name} />}
            </div>
            {canDownload ? (
              <Button asChild className="bg-gradient-primary shadow-glow" onClick={() => trackDownload(password)}>
                <a href={data.url} download={data.file.name}><Download className="w-4 h-4 mr-2" />Download</a>
              </Button>
            ) : (
              <div className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" /> View-only — downloads disabled by the owner.
              </div>
            )}
          </Card>
        ) : data?.type === "folder" ? (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold">📁 {data.folder.name}</h1>

            {/* Upload zone */}
            {canUpload && (
              <Card
                className="glass p-6 border-2 border-dashed border-border hover:border-primary/60 transition-colors cursor-pointer text-center"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); }}
                onDrop={onDrop}
              >
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = ""; }}
                />
                <UploadCloud className="w-8 h-8 mx-auto text-primary mb-2" />
                <div className="font-semibold">Drop files here or click to upload</div>
                <div className="text-xs text-muted-foreground mt-1">Max 100MB per file</div>
              </Card>
            )}

            {/* Upload progress list */}
            {uploads.length > 0 && (
              <Card className="glass p-3 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Uploads</div>
                {uploads.map((u, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <FileUp className="w-3 h-3 text-primary shrink-0" />
                      <span className="truncate flex-1 font-medium">{u.name}</span>
                      {u.status === "done" && <Check className="w-3.5 h-3.5 text-success" />}
                      {u.status === "error" && <AlertCircle className="w-3.5 h-3.5 text-destructive" />}
                      {u.status === "uploading" && <span className="text-muted-foreground">{u.pct}%</span>}
                    </div>
                    {u.status === "uploading" && <Progress value={u.pct} className="h-1" />}
                    {u.status === "error" && <div className="text-[11px] text-destructive">{u.error}</div>}
                  </div>
                ))}
              </Card>
            )}

            {/* File listing — hidden for upload-only links */}
            {data.caps.isUploadOnly ? (
              <Card className="glass p-6 text-center text-sm text-muted-foreground">
                <UploadCloud className="w-6 h-6 mx-auto mb-2 text-muted-foreground" />
                You can upload files to this folder. The owner has hidden the existing files from this link.
              </Card>
            ) : data.files.length === 0 ? (
              <Card className="glass p-6 text-center text-sm text-muted-foreground">No files in this folder yet.</Card>
            ) : (
              <Card className="glass divide-y divide-border">
                {data.files.map((f) => (
                  <div key={f.id} className="p-4 flex items-center gap-3">
                    <FileTypeIcon mime={f.mime_type} name={f.name} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{f.name}</div>
                      <div className="text-xs text-muted-foreground">{formatBytes(f.size)}</div>
                    </div>
                    {canDownload && (
                      <Button asChild size="sm" variant="outline" onClick={() => trackDownload(password)}>
                        <a href={f.url} download={f.name}><Download className="w-4 h-4" /></a>
                      </Button>
                    )}
                  </div>
                ))}
              </Card>
            )}
          </div>
        ) : null}
      </main>
    </div>
  );
}
