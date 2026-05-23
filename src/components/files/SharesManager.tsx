import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Copy, Eye, Download, Trash2, Loader2, Lock, Clock, Link2 } from "lucide-react";

type Share = {
  id: string; token: string; permission: string;
  expires_at: string | null; created_at: string;
  view_count: number; download_count: number;
  password_hash: string | null;
  last_viewed_at: string | null;
};

export function SharesManager({ fileId }: { fileId: string }) {
  const [shares, setShares] = useState<Share[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("share_links")
      .select("id,token,permission,expires_at,created_at,view_count,download_count,password_hash,last_viewed_at")
      .eq("file_id", fileId)
      .order("created_at", { ascending: false });
    setShares((data ?? []) as Share[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, [fileId]);

  const revoke = async (id: string) => {
    if (!confirm("Revoke this share link? It will stop working immediately.")) return;
    await supabase.from("share_links").delete().eq("id", id);
    toast.success("Link revoked");
    load();
  };

  const copy = (token: string) => {
    navigator.clipboard.writeText(`${window.location.origin}/share/${token}`);
    toast.success("Copied");
  };

  if (loading) {
    return <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;
  }

  if (shares.length === 0) {
    return (
      <div className="text-center py-6 text-sm text-muted-foreground bg-muted/40 rounded-lg">
        No active share links yet.
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-[40vh] overflow-y-auto scrollbar-thin pr-1">
      {shares.map((s) => {
        const expired = s.expires_at && new Date(s.expires_at) < new Date();
        return (
          <div key={s.id} className="p-3 rounded-lg border border-border bg-card space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="font-mono text-[11px] truncate">/share/{s.token.slice(0, 12)}…</span>
                {s.password_hash && <Lock className="w-3 h-3 text-muted-foreground shrink-0" />}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => copy(s.token)} title="Copy">
                  <Copy className="w-3.5 h-3.5" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive" onClick={() => revoke(s.id)} title="Revoke">
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <Badge variant="secondary" className="font-normal capitalize text-[10px] px-1.5 py-0 h-4">
                {s.permission}
              </Badge>
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Eye className="w-3 h-3" /> <span className="font-mono">{s.view_count}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Download className="w-3 h-3" /> <span className="font-mono">{s.download_count}</span>
              </span>
              {s.expires_at && (
                <span className={`inline-flex items-center gap-1 ${expired ? "text-destructive" : "text-muted-foreground"}`}>
                  <Clock className="w-3 h-3" />
                  {expired ? "Expired" : `Expires ${new Date(s.expires_at).toLocaleDateString()}`}
                </span>
              )}
              {s.last_viewed_at && (
                <span className="text-muted-foreground">
                  · Last seen {new Date(s.last_viewed_at).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
