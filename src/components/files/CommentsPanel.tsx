import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, MessageSquare, Send, Trash2, Check } from "lucide-react";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";

type Comment = {
  id: string; body: string; author_name: string | null;
  created_at: string; resolved: boolean; author_id: string;
};

export function CommentsPanel({ fileId }: { fileId: string }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("file_comments")
      .select("id,body,author_name,created_at,resolved,author_id")
      .eq("file_id", fileId)
      .order("created_at", { ascending: false });
    setComments((data ?? []) as Comment[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, [fileId]);

  const post = async () => {
    if (!user || !body.trim()) return;
    setBusy(true);
    const authorName =
      (user.user_metadata as { display_name?: string } | null)?.display_name
      ?? user.email?.split("@")[0]
      ?? "You";
    const { error } = await supabase.from("file_comments").insert({
      file_id: fileId,
      owner_id: user.id,
      author_id: user.id,
      author_name: authorName,
      body: body.trim(),
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    setBody("");
    load();
  };

  const toggleResolved = async (c: Comment) => {
    await supabase.from("file_comments").update({ resolved: !c.resolved }).eq("id", c.id);
    load();
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this comment?")) return;
    await supabase.from("file_comments").delete().eq("id", id);
    load();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <MessageSquare className="w-4 h-4" />
        <span>Comments — visible only to you.</span>
      </div>

      <div className="space-y-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Leave a note for yourself…"
          className="resize-none min-h-[70px]"
        />
        <div className="flex justify-end">
          <Button onClick={post} disabled={busy || !body.trim()} size="sm">
            {busy ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
            Post
          </Button>
        </div>
      </div>

      <div className="max-h-[40vh] overflow-y-auto scrollbar-thin space-y-2 pr-1">
        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
        ) : comments.length === 0 ? (
          <div className="text-center py-8 text-sm text-muted-foreground">No comments yet.</div>
        ) : (
          <AnimatePresence initial={false}>
            {comments.map((c) => (
              <motion.div
                key={c.id}
                layout
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className={`p-3 rounded-lg border ${c.resolved ? "bg-muted/40 border-border opacity-70" : "bg-card border-border"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      {c.author_name || "You"}
                      <span className="ml-2 text-[10px] font-mono font-normal text-muted-foreground">
                        {new Date(c.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className={`text-sm mt-1 whitespace-pre-wrap break-words ${c.resolved ? "line-through" : ""}`}>
                      {c.body}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <Button
                      size="icon" variant="ghost" className="h-7 w-7"
                      onClick={() => toggleResolved(c)}
                      title={c.resolved ? "Reopen" : "Resolve"}
                    >
                      <Check className={`w-3.5 h-3.5 ${c.resolved ? "text-success" : ""}`} />
                    </Button>
                    <Button
                      size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive"
                      onClick={() => remove(c.id)}
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
