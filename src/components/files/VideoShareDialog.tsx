import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Share2, Copy, Check, Eye, EyeOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { motion } from "framer-motion";

type Video = {
  id: string;
  title: string;
};

export default function VideoShareDialog({
  open,
  onOpenChange,
  video,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  video: Video | null;
}) {
  const { user } = useAuth();
  const [shareLink, setShareLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [loading, setLoading] = useState(false);

  const generateShareLink = async () => {
    if (!user || !video) return;
    setLoading(true);

    try {
      const token = Math.random().toString(36).substring(2, 15);
      
      // In a real app, you'd create a share_videos table or extend share_links
      // For now, we'll just generate a token
      const link = `${window.location.origin}/share/video/${token}`;
      setShareLink(link);
      toast.success("Share link generated!");
    } catch (error) {
      toast.error("Failed to generate share link");
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      toast.success("Link copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy link");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share "{video?.title}"</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!shareLink ? (
            <div className="text-center py-8">
              <Share2 className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
              <p className="text-sm text-muted-foreground mb-4">
                Generate a shareable link to let others view this video
              </p>
              <Button onClick={generateShareLink} disabled={loading} className="w-full">
                {loading ? "Generating..." : "Generate Share Link"}
              </Button>
            </div>
          ) : (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <div className="space-y-2">
                <Label>Share Link</Label>
                <div className="flex gap-2">
                  <input
                    type={showLink ? "text" : "password"}
                    value={shareLink}
                    readOnly
                    className="flex-1 px-3 py-2 rounded-lg border border-border bg-background text-sm"
                  />
                  <Button
                    size="icon"
                    variant="outline"
                    onClick={() => setShowLink(!showLink)}
                  >
                    {showLink ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </Button>
                </div>
              </div>

              <div className="p-4 rounded-lg bg-accent/5 border border-border/40">
                <p className="text-sm text-muted-foreground">
                  💡 Anyone with this link can view the video without signing in.
                </p>
              </div>

              <Button onClick={copyToClipboard} className="w-full gap-2">
                {copied ? (
                  <>
                    <Check className="w-4 h-4" /> Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Copy Link
                  </>
                )}
              </Button>

              <Button onClick={() => setShareLink("")} variant="outline" className="w-full">
                Generate New Link
              </Button>
            </motion.div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
