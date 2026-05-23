import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { logActivity, STORAGE_BUCKET } from "@/lib/storage";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Copy, Loader2, Trash2, History, Tag as TagIcon, Star, Pencil, FolderInput,
  Link2, Download, ArrowLeft, Check, GitBranch, RotateCcw, Folder,
  MessageSquare, Eye, ListChecks,
} from "lucide-react";
import { sha256Hex, randomToken, formatBytes } from "@/lib/storage";
import { CommentsPanel } from "./CommentsPanel";
import { SharesManager } from "./SharesManager";

export type FileRow = {
  id: string; name: string; size: number; mime_type: string | null;
  storage_path: string; current_version: number; starred: boolean;
  is_vault: boolean; tags: string[]; folder_id: string | null;
  deleted_at: string | null; updated_at: string; created_at: string;
};

type Tab = "main" | "rename" | "tags" | "share" | "versions" | "move" | "comments";

export function FileActionsDialog({
  file, open, onOpenChange, onChanged, initialTab = "main",
}: {
  file: FileRow | null; open: boolean; onOpenChange: (b: boolean) => void; onChanged: () => void;
  initialTab?: Tab;
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>("main");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [folders, setFolders] = useState<{ id: string; name: string }[]>([]);
  const [versions, setVersions] = useState<{ id: string; version_number: number; size: number; created_at: string; storage_path: string; note: string | null }[]>([]);
  const [shareExpiry, setShareExpiry] = useState<string>("7");
  const [sharePassword, setSharePassword] = useState("");
  const [withPassword, setWithPassword] = useState(false);
  const [sharePermission, setSharePermission] = useState<"view" | "download">("download");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [showSharesList, setShowSharesList] = useState(false);

  useEffect(() => {
    if (!open || !file) return;
    setTab(initialTab); setName(file.name); setTagsInput(file.tags.join(", ")); setShareUrl(null);
    setSharePassword(""); setWithPassword(false); setShareExpiry("7"); setSharePermission("download");
    setShowSharesList(false);
  }, [open, file, initialTab]);

  useEffect(() => {
    if (tab === "move" && user) {
      supabase.from("folders").select("id,name").eq("owner_id", user.id).is("deleted_at", null).order("name")
        .then(({ data }) => setFolders(data ?? []));
    }
    if (tab === "versions" && file) {
      supabase.from("file_versions").select("*").eq("file_id", file.id).order("version_number", { ascending: false })
        .then(({ data }) => setVersions(data ?? []));
    }
  }, [tab, user, file]);

  if (!file) return null;

  const rename = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const { error } = await supabase.from("files").update({ name: name.trim() }).eq("id", file.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Renamed");
    await logActivity("rename", "file", file.id, { name: name.trim() });
    onChanged(); onOpenChange(false);
  };

  const saveTags = async () => {
    const tags = tagsInput.split(",").map((s) => s.trim()).filter(Boolean);
    setBusy(true);
    const { error } = await supabase.from("files").update({ tags }).eq("id", file.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Tags saved");
    onChanged(); onOpenChange(false);
  };

  const moveTo = async (folderId: string | null) => {
    setBusy(true);
    const { error } = await supabase.from("files").update({ folder_id: folderId }).eq("id", file.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Moved");
    await logActivity("move", "file", file.id, {});
    onChanged(); onOpenChange(false);
  };

  const toggleStar = async () => {
    await supabase.from("files").update({ starred: !file.starred }).eq("id", file.id);
    onChanged();
  };

  const trash = async () => {
    if (!confirm(`Move "${file.name}" to trash?`)) return;
    await supabase.from("files").update({ deleted_at: new Date().toISOString() }).eq("id", file.id);
    await logActivity("trash", "file", file.id, {});
    toast.success("Moved to trash");
    onChanged(); onOpenChange(false);
  };

  const download = async () => {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(file.storage_path);
    if (error || !data) return toast.error("Download failed");
    const url = URL.createObjectURL(data);
    const a = document.createElement("a"); a.href = url; a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    await supabase.from("files").update({ last_accessed_at: new Date().toISOString() }).eq("id", file.id);
    await logActivity("download", "file", file.id, {});
  };

  const downloadVersion = async (v: { storage_path: string; version_number: number }) => {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).download(v.storage_path);
    if (error || !data) return toast.error("Download failed");
    const url = URL.createObjectURL(data);
    const a = document.createElement("a"); a.href = url; a.download = `${file.name}.v${v.version_number}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const restoreVersion = async (v: { storage_path: string; version_number: number; size: number }) => {
    if (!confirm(`Restore version ${v.version_number}? The current version will be saved as v${file.current_version + 1}.`)) return;
    setBusy(true);
    await supabase.from("file_versions").insert({
      owner_id: user!.id, file_id: file.id,
      version_number: file.current_version,
      storage_path: file.storage_path, size: file.size,
      note: `Replaced by restore of v${v.version_number}`,
    } as never);
    const { error } = await supabase.from("files").update({
      storage_path: v.storage_path,
      size: v.size,
      current_version: file.current_version + 1,
    }).eq("id", file.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`Restored v${v.version_number} as v${file.current_version + 1}`);
    await logActivity("restore_version", "file", file.id, { from: v.version_number });
    onChanged(); onOpenChange(false);
  };

  const createShareLink = async () => {
    if (!user) return;
    setBusy(true);
    const token = randomToken(28);
    const expires_at = shareExpiry === "never" ? null
      : new Date(Date.now() + parseInt(shareExpiry, 10) * 24 * 60 * 60 * 1000).toISOString();
    const password_hash = withPassword && sharePassword ? await sha256Hex(sharePassword) : null;
    const { error } = await supabase.from("share_links").insert({
      owner_id: user.id, file_id: file.id, token, expires_at, password_hash,
      permission: sharePermission,
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    const url = `${window.location.origin}/share/${token}`;
    setShareUrl(url);
    await logActivity("share", "file", file.id, { token, permission: sharePermission });
    toast.success("Share link created");
  };

  const back = () => setTab("main");

  const timeline = [
    { version_number: file.current_version, size: file.size, created_at: file.updated_at, storage_path: file.storage_path, id: "current", note: null, current: true },
    ...versions.filter((v) => v.version_number !== file.current_version).map((v) => ({ ...v, current: false })),
  ].sort((a, b) => b.version_number - a.version_number);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display truncate">{file.name}</DialogTitle>
          <DialogDescription>
            {formatBytes(file.size)} · v{file.current_version} · {new Date(file.updated_at).toLocaleString()}
          </DialogDescription>
        </DialogHeader>

        {tab === "main" && (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={download}><Download className="w-4 h-4 mr-2" />Download</Button>
            <Button variant="outline" onClick={toggleStar}>
              <Star className={`w-4 h-4 mr-2 ${file.starred ? "fill-warning text-warning" : ""}`} />
              {file.starred ? "Unstar" : "Star"}
            </Button>
            <Button variant="outline" onClick={() => setTab("rename")}><Pencil className="w-4 h-4 mr-2" />Rename</Button>
            <Button variant="outline" onClick={() => setTab("tags")}><TagIcon className="w-4 h-4 mr-2" />Tags</Button>
            <Button variant="outline" onClick={() => setTab("move")}><FolderInput className="w-4 h-4 mr-2" />Move</Button>
            <Button variant="outline" onClick={() => setTab("versions")}><History className="w-4 h-4 mr-2" />Versions</Button>
            <Button variant="outline" onClick={() => setTab("comments")}><MessageSquare className="w-4 h-4 mr-2" />Comments</Button>
            <Button variant="outline" onClick={() => setTab("share")}><Link2 className="w-4 h-4 mr-2" />Share</Button>
            <Button variant="destructive" onClick={trash} className="col-span-2"><Trash2 className="w-4 h-4 mr-2" />Move to trash</Button>
          </div>
        )}

        {tab === "rename" && (
          <div className="space-y-3">
            <Label>New name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <DialogFooter>
              <Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button>
              <Button onClick={rename} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Save</Button>
            </DialogFooter>
          </div>
        )}

        {tab === "tags" && (
          <div className="space-y-3">
            <Label>Tags (comma-separated)</Label>
            <Textarea value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="work, important, 2026" />
            <div className="flex flex-wrap gap-1">
              {tagsInput.split(",").map((t) => t.trim()).filter(Boolean).map((t) => (
                <Badge key={t} variant="secondary">{t}</Badge>
              ))}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button>
              <Button onClick={saveTags} disabled={busy}>Save</Button>
            </DialogFooter>
          </div>
        )}

        {tab === "move" && (
          <div className="space-y-1.5 max-h-80 overflow-y-auto scrollbar-thin">
            <button
              onClick={() => moveTo(null)}
              className="w-full flex items-center gap-2.5 p-3 rounded-lg hover:bg-muted text-left transition-colors"
            >
              <Folder className="w-4 h-4 text-primary" /> <span className="font-medium">My Drive (root)</span>
            </button>
            {folders.map((f) => (
              <button key={f.id}
                onClick={() => moveTo(f.id)}
                className="w-full flex items-center gap-2.5 p-3 rounded-lg hover:bg-muted text-left transition-colors"
              >
                <Folder className="w-4 h-4 text-primary" /> <span>{f.name}</span>
              </button>
            ))}
            <DialogFooter><Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button></DialogFooter>
          </div>
        )}

        {tab === "comments" && (
          <div className="space-y-3">
            <CommentsPanel fileId={file.id} />
            <DialogFooter><Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button></DialogFooter>
          </div>
        )}

        {tab === "versions" && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <GitBranch className="w-4 h-4" />
              <span>Version history — re-uploading the same filename creates a new version automatically.</span>
            </div>
            <div className="max-h-[55vh] overflow-y-auto scrollbar-thin">
              {timeline.length === 1 && (
                <div className="p-6 text-center text-sm text-muted-foreground bg-muted/40 rounded-lg">
                  Only the initial version exists. Re-upload a file with the same name to create v2.
                </div>
              )}
              <div className="relative pl-6">
                <div className="absolute left-2 top-2 bottom-2 w-px bg-border" />
                <div className="space-y-3">
                  {timeline.map((v) => (
                    <div key={v.id} className="relative">
                      <div className={`absolute -left-[18px] top-3 w-3 h-3 rounded-full border-2 ${v.current ? "bg-primary border-primary shadow-glow" : "bg-card border-border"}`} />
                      <div className={`p-3 rounded-lg border ${v.current ? "border-primary/40 bg-accent" : "border-border bg-card"}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-sm">v{v.version_number}</span>
                            {v.current && (
                              <Badge className="bg-primary/15 text-primary border-primary/30 text-[10px] hover:bg-primary/15">
                                <Check className="w-3 h-3 mr-1" />Current
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => downloadVersion(v)}>
                              <Download className="w-3.5 h-3.5" />
                            </Button>
                            {!v.current && (
                              <Button size="sm" variant="outline" className="h-7" onClick={() => restoreVersion(v)} disabled={busy}>
                                <RotateCcw className="w-3.5 h-3.5 mr-1" />Restore
                              </Button>
                            )}
                          </div>
                        </div>
                        <div className="text-xs text-muted-foreground mt-1 font-mono">
                          {formatBytes(v.size)} · {new Date(v.created_at).toLocaleString()}
                        </div>
                        {v.note && <div className="text-xs text-muted-foreground italic mt-1">{v.note}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <DialogFooter><Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button></DialogFooter>
          </div>
        )}

        {tab === "share" && (
          <div className="space-y-3">
            {showSharesList ? (
              <>
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">Active share links</div>
                  <Button variant="ghost" size="sm" onClick={() => setShowSharesList(false)}>
                    <ArrowLeft className="w-3.5 h-3.5 mr-1.5" />New link
                  </Button>
                </div>
                <SharesManager fileId={file.id} />
                <DialogFooter><Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button></DialogFooter>
              </>
            ) : !shareUrl ? (
              <>
                <div className="space-y-1.5">
                  <Label>Permission</Label>
                  <RadioGroup value={sharePermission} onValueChange={(v) => setSharePermission(v as "view" | "download")} className="grid grid-cols-2 gap-2">
                    <label className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${sharePermission === "view" ? "border-primary bg-accent" : "border-border hover:bg-muted/40"}`}>
                      <RadioGroupItem value="view" className="mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold flex items-center gap-1.5"><Eye className="w-3.5 h-3.5" />View only</div>
                        <div className="text-[11px] text-muted-foreground">Preview, no download</div>
                      </div>
                    </label>
                    <label className={`flex items-start gap-2 p-3 rounded-lg border cursor-pointer transition-colors ${sharePermission === "download" ? "border-primary bg-accent" : "border-border hover:bg-muted/40"}`}>
                      <RadioGroupItem value="download" className="mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold flex items-center gap-1.5"><Download className="w-3.5 h-3.5" />Download</div>
                        <div className="text-[11px] text-muted-foreground">Preview & download</div>
                      </div>
                    </label>
                  </RadioGroup>
                </div>
                <div className="space-y-1.5">
                  <Label>Expires in</Label>
                  <Select value={shareExpiry} onValueChange={setShareExpiry}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 day</SelectItem>
                      <SelectItem value="7">7 days</SelectItem>
                      <SelectItem value="30">30 days</SelectItem>
                      <SelectItem value="365">1 year</SelectItem>
                      <SelectItem value="never">Never</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border">
                  <Label htmlFor="pw-toggle" className="cursor-pointer">Require password</Label>
                  <Switch id="pw-toggle" checked={withPassword} onCheckedChange={setWithPassword} />
                </div>
                {withPassword && (
                  <Input type="text" placeholder="Set a password" value={sharePassword} onChange={(e) => setSharePassword(e.target.value)} />
                )}
                <Button variant="ghost" size="sm" onClick={() => setShowSharesList(true)} className="w-full justify-start text-muted-foreground hover:text-foreground">
                  <ListChecks className="w-4 h-4 mr-2" />Manage existing share links
                </Button>
                <DialogFooter>
                  <Button variant="ghost" onClick={back}><ArrowLeft className="w-4 h-4 mr-2" />Back</Button>
                  <Button onClick={createShareLink} disabled={busy || (withPassword && !sharePassword)}>
                    {busy && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Generate link
                  </Button>
                </DialogFooter>
              </>
            ) : (
              <>
                <div className="p-3 rounded-lg bg-muted/60 border border-border break-all font-mono text-xs">{shareUrl}</div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => { setShareUrl(null); setShowSharesList(true); }}>
                    <ListChecks className="w-4 h-4 mr-2" />Manage links
                  </Button>
                  <Button onClick={() => { navigator.clipboard.writeText(shareUrl); toast.success("Copied!"); }}>
                    <Copy className="w-4 h-4 mr-2" />Copy link
                  </Button>
                </DialogFooter>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
