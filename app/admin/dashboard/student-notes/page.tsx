"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  NotebookPen,
  RefreshCw,
  Search,
  FileText,
  CheckSquare,
  Square,
  PlayCircle,
  Heading,
  Copy,
  Check,
  Users,
  Layers,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { adminGet } from "@/lib/admin-api";
import PageHeader from "@/components/page-header";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface TodoEntry {
  id?: string;
  text?: string;
  done?: boolean;
}

interface NoteBlock {
  id: string;
  kind: "heading" | "text" | "todo" | "video";
  position: number;
  title: string | null;
  body: string | null;
  link: string | null;
  todos: TodoEntry[];
  created_on: string;
  updated_on: string;
}

interface StudentNoteFolder {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  created_on: string;
  updated_on: string;
  student_name: string;
  student_email: string | null;
  program: string | null;
  faculty: string | null;
  semester: string | null;
  block_count: number;
  word_count: number;
  kind_counts: {
    heading: number;
    text: number;
    todo: number;
    video: number;
  };
  items: NoteBlock[];
}

interface StudentNotesResponse {
  missing?: boolean;
  summary: {
    total_folders: number;
    unique_students: number;
    total_blocks: number;
    total_words: number;
    blocks_by_kind: {
      heading: number;
      text: number;
      todo: number;
      video: number;
    };
    top_programs: Array<{ program: string; count: number }>;
  };
  folders: StudentNoteFolder[];
}

type KindFilter = "all" | "non_empty" | "text" | "todo" | "video";

function argbToCss(argb: string | null): string | undefined {
  if (!argb) return undefined;
  const cleaned = argb.replace(/^#/, "").trim();
  if (cleaned.length === 8) return `#${cleaned.slice(2)}`;
  if (cleaned.length === 6) return `#${cleaned}`;
  return undefined;
}

function folderToPlainText(folder: StudentNoteFolder): string {
  const lines: string[] = [
    `# ${folder.name}`,
    `Student: ${folder.student_name}${folder.student_email ? ` (${folder.student_email})` : ""}`,
    "",
  ];
  for (const item of folder.items) {
    if (item.kind === "heading" && item.body) {
      lines.push(`## ${item.body}`, "");
    } else if (item.kind === "text" && item.body) {
      lines.push(item.body, "");
    } else if (item.kind === "todo") {
      if (item.body) lines.push(item.body);
      for (const t of item.todos) {
        lines.push(`- [${t.done ? "x" : " "}] ${t.text ?? ""}`);
      }
      lines.push("");
    } else if (item.kind === "video") {
      lines.push(`Video: ${item.title || item.link || ""}`, item.link || "", "");
    }
  }
  return lines.join("\n").trim();
}

export default function StudentNotesAdminPage() {
  const [data, setData] = useState<StudentNotesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<KindFilter>("non_empty");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await adminGet<StudentNotesResponse>("/api/admin/student-notes");
      setData(res);
      if (res.folders.length > 0) {
        setSelectedId((prev) =>
          prev && res.folders.some((f) => f.id === prev)
            ? prev
            : res.folders[0].id,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load student notes.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredFolders = useMemo(() => {
    const folders = data?.folders ?? [];
    const q = search.trim().toLowerCase();
    return folders.filter((f) => {
      if (filter === "non_empty" && f.block_count === 0) return false;
      if (filter === "text" && f.kind_counts.text === 0 && f.kind_counts.heading === 0) {
        return false;
      }
      if (filter === "todo" && f.kind_counts.todo === 0) return false;
      if (filter === "video" && f.kind_counts.video === 0) return false;

      if (!q) return true;
      if (
        f.name.toLowerCase().includes(q) ||
        f.student_name.toLowerCase().includes(q) ||
        (f.student_email ?? "").toLowerCase().includes(q) ||
        (f.program ?? "").toLowerCase().includes(q) ||
        (f.faculty ?? "").toLowerCase().includes(q)
      ) {
        return true;
      }
      return f.items.some(
        (it) =>
          (it.body ?? "").toLowerCase().includes(q) ||
          (it.title ?? "").toLowerCase().includes(q) ||
          it.todos.some((t) => (t.text ?? "").toLowerCase().includes(q)),
      );
    });
  }, [data, search, filter]);

  const selectedFolder = useMemo(() => {
    if (!filteredFolders.length) return null;
    return (
      filteredFolders.find((f) => f.id === selectedId) ?? filteredFolders[0]
    );
  }, [filteredFolders, selectedId]);

  const handleCopy = async () => {
    if (!selectedFolder) return;
    await navigator.clipboard.writeText(folderToPlainText(selectedFolder));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const summary = data?.summary;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Note Documents"
        subtitle="Inspect and analyze personal study folders, written notes, saved AI answers, checklists, and YouTube links created by students."
        actions={
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={cn("mr-2 size-4", loading && "animate-spin")} />
            Refresh
          </Button>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Analytics KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <NotebookPen className="size-3.5" /> Note Documents
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-7 w-16" /> : summary?.total_folders ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Users className="size-3.5" /> Students Writing Notes
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-7 w-16" /> : summary?.unique_students ?? 0}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <Layers className="size-3.5" /> Saved Blocks
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? <Skeleton className="h-7 w-16" /> : summary?.total_blocks ?? 0}
            </CardTitle>
          </CardHeader>
          {summary && (
            <CardContent className="pt-0 text-xs text-muted-foreground">
              {summary.blocks_by_kind.text} text · {summary.blocks_by_kind.heading} headings ·{" "}
              {summary.blocks_by_kind.todo} todos · {summary.blocks_by_kind.video} videos
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-1.5">
              <BookOpen className="size-3.5" /> Total Words Written
            </CardDescription>
            <CardTitle className="text-2xl">
              {loading ? (
                <Skeleton className="h-7 w-20" />
              ) : (
                (summary?.total_words ?? 0).toLocaleString()
              )}
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Top Programs Breakdown */}
      {summary && summary.top_programs.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Top Programs Creating Notes</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {summary.top_programs.map((p) => (
              <Badge key={p.program} variant="secondary" className="gap-1.5 py-1">
                <span>{p.program}</span>
                <span className="font-mono text-xs opacity-75">({p.count})</span>
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search notes, student name, program, or content..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["non_empty", "With content"],
              ["all", "All folders"],
              ["text", "Written notes"],
              ["todo", "Checklists"],
              ["video", "Videos"],
            ] as Array<[KindFilter, string]>
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? "default" : "outline"}
              onClick={() => setFilter(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {/* Master-Detail Note Document Viewer */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Folder list */}
        <Card className="lg:col-span-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">
              Documents ({filteredFolders.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[540px]">
              {loading ? (
                <div className="space-y-3 p-4">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : filteredFolders.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  No matching student note documents found.
                </div>
              ) : (
                <div className="divide-y">
                  {filteredFolders.map((folder) => {
                    const active = selectedFolder?.id === folder.id;
                    const dotColor = argbToCss(folder.color);
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => setSelectedId(folder.id)}
                        className={cn(
                          "w-full px-4 py-3 text-left transition-colors hover:bg-muted/50",
                          active && "bg-primary/5 border-l-2 border-l-primary",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="size-2.5 shrink-0 rounded-full bg-primary"
                              style={dotColor ? { backgroundColor: dotColor } : undefined}
                            />
                            <span className="truncate font-medium text-sm">
                              {folder.name}
                            </span>
                          </div>
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            {new Date(folder.updated_on).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {folder.student_name}
                          {folder.program ? ` · ${folder.program}` : ""}
                          {folder.semester ? ` · ${folder.semester}` : ""}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Badge variant="outline" className="text-[10px] py-0">
                            {folder.block_count} blocks
                          </Badge>
                          {folder.word_count > 0 && (
                            <Badge variant="outline" className="text-[10px] py-0">
                              {folder.word_count} words
                            </Badge>
                          )}
                          {folder.kind_counts.video > 0 && (
                            <Badge variant="secondary" className="text-[10px] py-0">
                              {folder.kind_counts.video} videos
                            </Badge>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Document reader */}
        <Card className="lg:col-span-7">
          {selectedFolder ? (
            <>
              <CardHeader className="border-b pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">{selectedFolder.name}</CardTitle>
                    <CardDescription className="mt-1">
                      By {selectedFolder.student_name}
                      {selectedFolder.student_email
                        ? ` (${selectedFolder.student_email})`
                        : ""}
                      {selectedFolder.program ? ` · ${selectedFolder.program}` : ""}
                      {selectedFolder.semester ? ` · ${selectedFolder.semester}` : ""}
                    </CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleCopy}>
                    {copied ? (
                      <>
                        <Check className="mr-1.5 size-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="mr-1.5 size-3.5" /> Copy
                      </>
                    )}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <ScrollArea className="h-[480px] p-5">
                  {selectedFolder.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      This folder has no saved blocks yet.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      {selectedFolder.items.map((item) => {
                        if (item.kind === "heading") {
                          return (
                            <div
                              key={item.id}
                              className="flex items-start gap-2 pt-2"
                            >
                              <Heading className="mt-1 size-4 shrink-0 text-primary" />
                              <h3 className="text-base font-bold">
                                {item.body || "(Empty heading)"}
                              </h3>
                            </div>
                          );
                        }

                        if (item.kind === "text") {
                          return (
                            <div
                              key={item.id}
                              className="rounded-lg border bg-muted/30 p-3.5 text-sm leading-relaxed whitespace-pre-wrap"
                            >
                              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                                <FileText className="size-3" /> Written Note
                              </div>
                              {item.body || "(Empty note)"}
                            </div>
                          );
                        }

                        if (item.kind === "todo") {
                          const doneCount = item.todos.filter((t) => t.done).length;
                          return (
                            <div
                              key={item.id}
                              className="rounded-lg border p-3.5 space-y-2"
                            >
                              <div className="flex items-center justify-between text-xs text-muted-foreground">
                                <span className="font-medium">
                                  {item.body || "Study Checklist"}
                                </span>
                                <span>
                                  {doneCount}/{item.todos.length} done
                                </span>
                              </div>
                              <ul className="space-y-1.5">
                                {item.todos.map((t, idx) => (
                                  <li
                                    key={t.id || idx}
                                    className="flex items-start gap-2 text-sm"
                                  >
                                    {t.done ? (
                                      <CheckSquare className="mt-0.5 size-4 shrink-0 text-green-600" />
                                    ) : (
                                      <Square className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                                    )}
                                    <span
                                      className={cn(
                                        t.done && "line-through text-muted-foreground",
                                      )}
                                    >
                                      {t.text || ""}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 rounded-lg border p-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <PlayCircle className="size-5 shrink-0 text-red-500" />
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium">
                                  {item.title || "Saved YouTube Video"}
                                </div>
                                {item.link && (
                                  <div className="truncate text-xs text-muted-foreground">
                                    {item.link}
                                  </div>
                                )}
                              </div>
                            </div>
                            {item.link && (
                              <a
                                href={item.link}
                                target="_blank"
                                rel="noreferrer"
                                className="shrink-0 text-primary hover:underline"
                              >
                                <ExternalLink className="size-4" />
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </>
          ) : (
            <div className="flex h-[540px] items-center justify-center p-8 text-sm text-muted-foreground">
              Select a student note document on the left to read its blocks.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
