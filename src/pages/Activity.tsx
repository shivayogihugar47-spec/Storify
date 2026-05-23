import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Activity as ActivityIcon, Upload, Download, Trash2, Pencil, Star, Lock, Share2, History as HistoryIcon, FolderInput } from "lucide-react";

type ActRow = { id: string; action: string; target_type: string; target_id: string | null; metadata: Record<string, unknown>; created_at: string };

const iconMap: Record<string, React.ElementType> = {
  upload: Upload, download: Download, trash: Trash2, purge: Trash2, rename: Pencil,
  star: Star, vault_upload: Lock, share: Share2, restore_version: HistoryIcon, new_version: HistoryIcon, move: FolderInput,
};

export default function Activity() {
  const { user } = useAuth();
  const [rows, setRows] = useState<ActRow[]>([]);

  useEffect(() => {
    if (!user) return;
    supabase.from("activity").select("*").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(200)
      .then(({ data }) => setRows((data ?? []) as ActRow[]));
  }, [user]);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold flex items-center gap-2"><ActivityIcon className="w-7 h-7 text-primary" />Activity</h1>
      {rows.length === 0 ? (
        <Card className="glass p-10 text-center text-muted-foreground">No activity yet.</Card>
      ) : (
        <Card className="glass p-2">
          <ol className="relative">
            {rows.map((r, i) => {
              const Icon = iconMap[r.action] ?? ActivityIcon;
              const meta = r.metadata as { name?: string; version?: number };
              return (
                <li key={r.id} className="flex gap-3 p-3 border-b border-border last:border-0">
                  <div className="w-9 h-9 rounded-lg bg-surface-2 flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm">
                      <span className="font-medium capitalize">{r.action.replace(/_/g, " ")}</span>{" "}
                      {meta.name && <span className="text-muted-foreground">— {meta.name}</span>}
                      {meta.version && <span className="text-muted-foreground"> (v{meta.version})</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</div>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      )}
    </div>
  );
}
