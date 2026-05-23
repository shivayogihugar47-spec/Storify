import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Settings as SettingsIcon, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatBytes, STORAGE_QUOTA_BYTES } from "@/lib/storage";
import { Progress } from "@/components/ui/progress";

export default function Settings() {
  const { user, signOut } = useAuth();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState(0);

  useEffect(() => {
    if (!user) return;
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle()
      .then(({ data }) => setName(data?.display_name ?? ""));
    supabase.from("files").select("size").eq("owner_id", user.id).is("deleted_at", null)
      .then(({ data }) => setUsed((data ?? []).reduce((a, f: { size: number }) => a + (f.size || 0), 0)));
  }, [user]);

  const save = async () => {
    if (!user) return;
    setBusy(true);
    await supabase.from("profiles").update({ display_name: name }).eq("id", user.id);
    setBusy(false); toast.success("Saved");
  };

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-display text-3xl font-bold flex items-center gap-2"><SettingsIcon className="w-7 h-7" />Settings</h1>
      <Card className="glass p-6 space-y-4">
        <h2 className="font-display font-semibold">Profile</h2>
        <div className="space-y-2">
          <Label>Email</Label>
          <Input value={user?.email ?? ""} disabled />
        </div>
        <div className="space-y-2">
          <Label>Display name</Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button onClick={save} disabled={busy}>{busy && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Save</Button>
      </Card>
      <Card className="glass p-6 space-y-3">
        <h2 className="font-display font-semibold">Storage</h2>
        <Progress value={Math.min(100, (used / STORAGE_QUOTA_BYTES) * 100)} />
        <p className="text-sm text-muted-foreground">{formatBytes(used)} of {formatBytes(STORAGE_QUOTA_BYTES)} used</p>
      </Card>
      <Card className="glass p-6 space-y-3">
        <h2 className="font-display font-semibold">Account</h2>
        <Button variant="destructive" onClick={() => signOut()}>Sign out</Button>
      </Card>
    </div>
  );
}
