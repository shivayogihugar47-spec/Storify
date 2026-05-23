import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuLabel, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { ArrowUpDown, Check, Filter, Image as ImageIcon, FileText, Film, Music, Archive, File } from "lucide-react";

export type SortKey = "updated" | "name" | "size";
export type SortDir = "asc" | "desc";
export type TypeFilter = "all" | "image" | "video" | "audio" | "pdf" | "doc" | "archive" | "other";

const TYPE_LABELS: Record<TypeFilter, string> = {
  all: "All types", image: "Images", video: "Videos", audio: "Audio",
  pdf: "PDFs", doc: "Documents", archive: "Archives", other: "Other",
};

const TYPE_ICONS: Record<TypeFilter, React.ComponentType<{ className?: string }>> = {
  all: File, image: ImageIcon, video: Film, audio: Music,
  pdf: FileText, doc: FileText, archive: Archive, other: File,
};

export function SortFilterBar({
  sortKey, sortDir, onSortChange,
  typeFilter, onTypeChange,
}: {
  sortKey: SortKey; sortDir: SortDir;
  onSortChange: (k: SortKey, d: SortDir) => void;
  typeFilter: TypeFilter;
  onTypeChange: (t: TypeFilter) => void;
}) {
  const sortLabel = sortKey === "updated" ? "Modified" : sortKey === "name" ? "Name" : "Size";
  const TypeIcon = TYPE_ICONS[typeFilter];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="bg-card h-8">
            <ArrowUpDown className="w-3.5 h-3.5 mr-1.5" />
            {sortLabel} <span className="opacity-60 ml-1">{sortDir === "asc" ? "↑" : "↓"}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuLabel className="text-[11px]">Sort by</DropdownMenuLabel>
          {([
            ["updated", "Last modified"],
            ["name", "Name"],
            ["size", "Size"],
          ] as [SortKey, string][]).map(([k, label]) => (
            <DropdownMenuItem key={k} onClick={() => onSortChange(k, sortDir)}>
              {sortKey === k && <Check className="w-3.5 h-3.5 mr-2" />}
              <span className={sortKey === k ? "font-semibold" : sortKey === k ? "" : "ml-[22px]"}>{label}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => onSortChange(sortKey, sortDir === "asc" ? "desc" : "asc")}>
            <ArrowUpDown className="w-3.5 h-3.5 mr-2" />
            {sortDir === "asc" ? "Descending" : "Ascending"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="bg-card h-8">
            <Filter className="w-3.5 h-3.5 mr-1.5" />
            <TypeIcon className="w-3.5 h-3.5 mr-1.5" />
            {TYPE_LABELS[typeFilter]}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuLabel className="text-[11px]">Filter by type</DropdownMenuLabel>
          {(Object.keys(TYPE_LABELS) as TypeFilter[]).map((t) => {
            const Icon = TYPE_ICONS[t];
            return (
              <DropdownMenuItem key={t} onClick={() => onTypeChange(t)}>
                {typeFilter === t ? <Check className="w-3.5 h-3.5 mr-2" /> : <Icon className="w-3.5 h-3.5 mr-2 opacity-70" />}
                {TYPE_LABELS[t]}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function matchesType(mime: string | null, name: string, t: TypeFilter): boolean {
  if (t === "all") return true;
  const m = (mime || "").toLowerCase();
  const ext = (name.split(".").pop() || "").toLowerCase();
  switch (t) {
    case "image": return m.startsWith("image/");
    case "video": return m.startsWith("video/");
    case "audio": return m.startsWith("audio/");
    case "pdf": return m === "application/pdf" || ext === "pdf";
    case "doc": return ["doc","docx","ppt","pptx","xls","xlsx","odt","ods","odp","txt","md","rtf"].includes(ext);
    case "archive": return ["zip","rar","7z","tar","gz","bz2"].includes(ext);
    case "other":
      return !m.startsWith("image/") && !m.startsWith("video/") && !m.startsWith("audio/")
        && m !== "application/pdf"
        && !["doc","docx","ppt","pptx","xls","xlsx","odt","ods","odp","txt","md","rtf","pdf","zip","rar","7z","tar","gz","bz2"].includes(ext);
  }
}
