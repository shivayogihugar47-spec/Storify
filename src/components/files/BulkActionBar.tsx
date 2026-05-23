import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Star, Trash2, FolderInput, X, Download } from "lucide-react";

export function BulkActionBar({
  count, onStar, onMove, onTrash, onDownload, onClear,
}: {
  count: number;
  onStar: () => void;
  onMove: () => void;
  onTrash: () => void;
  onDownload: () => void;
  onClear: () => void;
}) {
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ y: 80, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 80, opacity: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40"
        >
          <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-card border border-border shadow-elegant ring-1 ring-primary/10">
            <div className="px-2.5 py-1 rounded-xl bg-primary/10 text-primary text-sm font-semibold tabular-nums">
              {count} selected
            </div>
            <div className="w-px h-6 bg-border mx-0.5" />
            <Button variant="ghost" size="sm" onClick={onStar} className="h-8">
              <Star className="w-4 h-4 mr-1.5" />Star
            </Button>
            <Button variant="ghost" size="sm" onClick={onDownload} className="h-8">
              <Download className="w-4 h-4 mr-1.5" />Download
            </Button>
            <Button variant="ghost" size="sm" onClick={onMove} className="h-8">
              <FolderInput className="w-4 h-4 mr-1.5" />Move
            </Button>
            <Button variant="ghost" size="sm" onClick={onTrash} className="h-8 text-destructive hover:text-destructive">
              <Trash2 className="w-4 h-4 mr-1.5" />Trash
            </Button>
            <div className="w-px h-6 bg-border mx-0.5" />
            <Button variant="ghost" size="icon" onClick={onClear} className="h-8 w-8" aria-label="Clear selection">
              <X className="w-4 h-4" />
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
