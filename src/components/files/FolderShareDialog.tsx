import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { logActivity, randomToken } from "@/lib/storage";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import {
  Copy, Loader2, Eye, Download, Upload, Pencil, Link2, Trash2, Clock, ArrowLeft, Check,
} from "lucide-react";

type Permission = "view" | "download" | "upload" | "contribute" | "edit";

const PERMISSIONS: { value: Permission; label: string; desc: string; Icon: typeof Eye }[] = [
  { value: "view", label: "Viewer", desc: "View files, no download", Icon: Eye },
  { value: "download", label: "Downloader", desc: "View & download files", Icon: Download },
  { value: "upload", label: "Uploader", desc: "Add files only (can't see existing)", Icon: Upload },
  { value: "contribute", label: "Contributor", desc: "View, download & upload", Icon: Link2 },
  { value: "edit", label: "Editor", desc: "Full access (view, upload, delete)", Icon: Pencil },
];

type Share = {
  id: string; token: string; permission: string;
  expires_at: string | null; created_at: string;
  view_count: number; download_count: number;
  last_viewed_at: string | null;
};

export function FolderShareDialog({
  folder, open, onOpenChange,
}: {
  folder: { id: string; name: string } | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { user } = useAuth();
  const [permission, setPermission] = useState<Permission>("contribute");
  const [expiry, setExpiry] = useState<string>("7");
  const [busy, setBusy] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shares, setShares] = useState<Share[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const loadShares = async () => {
    if (!folder) return;
    setLoadingList(true);
    const { data } = await supabase
      .from("share_links")
      .select("id,token,permission,expires_at,created_at,view_count,download_count,last_viewed_at")
      .eq("folder_id", folder.id)
      .order("created_at", { ascending: false });
    setShares((data ?? []) as Share[]);
    setLoadingList(false);
  };

  useEffect(() => {
    if (open && folder) {
      setPermission("contribute");
      setExpiry("7");
      setShareUrl(null);
      loadShares();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, folder]);

  if (!folder) return null;

  const create = async () => {
    if (!user) return;
    setBusy(true);
    const token = randomToken(28);
    const expires_at = expiry === "never"
      ? null
      : new Date(Date.now() + parseInt(expiry, 10) * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase.from("share_links").insert({
      owner_id: user.id, folder_id: folder.id, token,
      expires_at, permission,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    const url = `${window.location.origin}/share/${token}`;
    setShareUrl(url);
    await navigator.clipboard.writeText(url).catch(() => {});
    await logActivity("share", "folder", folder.id, { token, permission });
    toast.success("Share link created & copied");
    loadShares();
  };

  const revoke = async (id: string) => {
    if (!confirm("Revoke this share link? It will stop working immediately.")) return;
    await supabase.from("share_links").delete().eq("id", id);
    toast.success("Link revoked");
    loadShares();
  };

  const copy = (token: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/share/${token}`);
    toast.success("Copied");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display truncate">Share "{folder.name}"</DialogTitle>
          <DialogDescription>
            Anyone with the link can access this folder based on the permission you choose.
          </DialogDescription>
        </DialogHeader>

        {shareUrl ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-primary/40 bg-accent p-4 space-y-2">
              <div className="text-sm font-semibold flex items-center gap-1.5">
                <Check className="w-4 h-4 text-primary" /> Link ready
              </div>
              <div className="flex items-center gap-2">
                <Input readOnly value={shareUrl} className="font-mono text-xs" />
                <Button size="icon" variant="outline" onClick={() => { navigator.clipboard.writeText(shareUrl); toast.success("Copied"); }}>
                  <Copy className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <Button variant="ghost" className="w-full" onClick={() => setShareUrl(null)}>
              <ArrowLeft className="w-4 h-4 mr-2" />Create another
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Permission</Label>
              <RadioGroup value={permission} onValueChange={(v) => setPermission(v as Permission)} className="grid grid-cols-1 gap-1.5">
                {PERMISSIONS.map(({ value, label, desc, Icon }) => (
                  <label
                    key={value}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      permission === value ? "border-primary bg-accent" : "border-border hover:bg-muted/40"
                    }`}
                  >
                    <RadioGroupItem value={value} className="mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5" />{label}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{desc}</div>
                    </div>
                  </label>
                ))}
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />Expires after</Label>
              <Select value={expiry} onValueChange={setExpiry}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 day</SelectItem>
                  <SelectItem value="7">7 days</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                  <SelectItem value="90">90 days</SelectItem>
                  <SelectItem value="never">Never</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button onClick={create} disabled={busy} className="w-full bg-gradient-primary shadow-glow">
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              <Link2 className="w-4 h-4 mr-2" />Create share link
            </Button>
          </div>
        )}

        <div className="border-t border-border pt-3 space-y-2">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Active links</div>
          {loadingList ? (
            <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-primary" /></div>
          ) : shares.length === 0 ? (
            <div className="text-center py-4 text-xs text-muted-foreground bg-muted/40 rounded-lg">No active share links yet.</div>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto scrollbar-thin pr-1">
              {shares.map((s) => {
                const expired = s.expires_at && new Date(s.expires_at) < new Date();
                return (
                  <div key={s.id} className="p-2 rounded-md border border-border bg-card flex items-center gap-2 text-xs">
                    <Link2 className="w-3 h-3 text-primary shrink-0" />
                    <span className="font-mono truncate flex-1">/share/{s.token.slice(0, 12)}…</span>
                    <Badge variant="secondary" className="capitalize text-[10px] h-4 px-1.5 font-normal">{s.permission}</Badge>
                    <span className="inline-flex items-center gap-0.5 text-muted-foreground"><Eye className="w-3 h-3" />{s.view_count}</span>
                    {expired && <Badge variant="destructive" className="text-[10px] h-4 px-1.5">Expired</Badge>}
                    <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => copy(s.token)}>
                      <Copy className="w-3 h-3" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-6 w-6 hover:text-destructive" onClick={() => revoke(s.id)}>
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
