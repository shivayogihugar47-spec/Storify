import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileTypeIcon } from "@/components/files/FileTypeIcon";
import { FileActionsDialog, type FileRow } from "@/components/files/FileActionsDialog";
import { formatBytes, STORAGE_BUCKET, logActivity } from "@/lib/storage";
import { toast } from "sonner";
import { Star, Clock, Trash2, RotateCcw, X, Share2, Copy, Loader2 } from "lucide-react";

function FileGrid({ files, onOpen, emptyText }: { files: FileRow[]; onOpen: (f: FileRow) => void; emptyText: string }) {
  if (files.length === 0) return <Card className="glass p-10 text-center text-muted-foreground">{emptyText}</Card>;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
      {files.map((f) => (
        <Card key={f.id} className="glass p-4 cursor-pointer hover:border-primary/60" onClick={() => onOpen(f)}>
          <FileTypeIcon mime={f.mime_type} name={f.name} className="w-10 h-10 mb-2" />
          <div className="font-medium text-sm truncate">{f.name}</div>
          <div className="text-[11px] text-muted-foreground">{formatBytes(f.size)}</div>
        </Card>
      ))}
    </div>
  );
}

export function Starred() {
  const { user } = useAuth();
  const [files, setFiles] = useState<FileRow[]>([]);
  const [active, setActive] = useState<FileRow | null>(null);
  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("files").select("*").eq("owner_id", user.id)
      .eq("starred", true).is("deleted_at", null).order("updated_at", { ascending: false });
    setFiles((data ?? []) as FileRow[]);
  }, [user]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold flex items-center gap-2"><Star className="w-7 h-7 text-warning" />Starred</h1>
      <FileGrid files={files} onOpen={setActive} emptyText="No starred files. Star files from My Drive to see them here." />
      <FileActionsDialog file={active} open={!!active} onOpenChange={(o) => !o && setActive(null)} onChanged={load} />
    </div>
  );
}

export function Recent() {
  const { user } = useAuth();
  const [files, setFiles] = useState<FileRow[]>([]);
  const [active, setActive] = useState<FileRow | null>(null);
  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("files").select("*").eq("owner_id", user.id).is("deleted_at", null)
      .order("last_accessed_at", { ascending: false, nullsFirst: false }).limit(50);
    setFiles((data ?? []) as FileRow[]);
  }, [user]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold flex items-center gap-2"><Clock className="w-7 h-7 text-primary" />Recent</h1>
      <FileGrid files={files} onOpen={setActive} emptyText="No recently accessed files yet." />
      <FileActionsDialog file={active} open={!!active} onOpenChange={(o) => !o && setActive(null)} onChanged={load} />
    </div>
  );
}

export function Trash() {
  const { user } = useAuth();
  const [files, setFiles] = useState<FileRow[]>([]);
  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("files").select("*").eq("owner_id", user.id)
      .not("deleted_at", "is", null).order("deleted_at", { ascending: false });
    setFiles((data ?? []) as FileRow[]);
  }, [user]);
  useEffect(() => { load(); }, [load]);

  const restore = async (f: FileRow) => {
    await supabase.from("files").update({ deleted_at: null }).eq("id", f.id);
    toast.success("Restored"); load();
  };
  const purge = async (f: FileRow) => {
    if (!confirm(`Permanently delete "${f.name}"? This cannot be undone.`)) return;
    await supabase.storage.from(STORAGE_BUCKET).remove([f.storage_path]);
    await supabase.from("files").delete().eq("id", f.id);
    await logActivity("purge", "file", f.id, { name: f.name });
    toast.success("Deleted"); load();
  };
  const emptyTrash = async () => {
    if (!confirm("Empty trash? All items will be permanently deleted.")) return;
    for (const f of files) {
      await supabase.storage.from(STORAGE_BUCKET).remove([f.storage_path]);
      await supabase.from("files").delete().eq("id", f.id);
    }
    toast.success("Trash emptied"); load();
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="font-display text-3xl font-bold flex items-center gap-2"><Trash2 className="w-7 h-7" />Trash</h1>
        {files.length > 0 && <Button variant="destructive" onClick={emptyTrash}>Empty trash</Button>}
      </div>
      {files.length === 0 ? (
        <Card className="glass p-10 text-center text-muted-foreground">Trash is empty.</Card>
      ) : (
        <div className="glass rounded-xl divide-y divide-border">
          {files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 p-3">
              <FileTypeIcon mime={f.mime_type} name={f.name} />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{f.name}</div>
                <div className="text-xs text-muted-foreground">{formatBytes(f.size)}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => restore(f)}><RotateCcw className="w-4 h-4 mr-1.5" />Restore</Button>
              <Button size="sm" variant="ghost" onClick={() => purge(f)}><X className="w-4 h-4" /></Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function Shared() {
  const { user } = useAuth();
  const [links, setLinks] = useState<{ id: string; token: string; expires_at: string | null; password_hash: string | null; file_id: string | null; folder_id: string | null; created_at: string }[]>([]);
  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase.from("share_links").select("*").eq("owner_id", user.id).order("created_at", { ascending: false });
    setLinks((data ?? []) as never);
  }, [user]);
  useEffect(() => { load(); }, [load]);
  const revoke = async (id: string) => {
    if (!confirm("Revoke this link?")) return;
    await supabase.from("share_links").delete().eq("id", id);
    toast.success("Revoked"); load();
  };
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold flex items-center gap-2"><Share2 className="w-7 h-7 text-emerald-400" />Shared links</h1>
      {links.length === 0 ? (
        <Card className="glass p-10 text-center text-muted-foreground">No active share links.</Card>
      ) : (
        <div className="glass rounded-xl divide-y divide-border">
          {links.map((l) => {
            const url = `${window.location.origin}/share/${l.token}`;
            const expired = l.expires_at && new Date(l.expires_at) < new Date();
            return (
              <div key={l.id} className="p-4 flex flex-wrap items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-xs truncate">{url}</div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {l.file_id ? "File" : "Folder"} · {l.password_hash ? "🔒 Password " : ""}
                    {l.expires_at ? (expired ? "❌ Expired" : `Expires ${new Date(l.expires_at).toLocaleDateString()}`) : "Never expires"}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(url); toast.success("Copied"); }}>
                  <Copy className="w-4 h-4 mr-1.5" />Copy
                </Button>
                <Button size="sm" variant="destructive" onClick={() => revoke(l.id)}>Revoke</Button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
