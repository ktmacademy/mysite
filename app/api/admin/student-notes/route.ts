import { NextResponse } from "next/server";
import { requireAdmin, listAuthUsers, tableMissing } from "@/lib/server/admin";

interface RawFolder {
  id: string;
  user_id: string;
  name: string;
  color: string | null;
  created_on: string;
}

interface RawTodo {
  id?: string;
  text?: string;
  done?: boolean;
}

interface RawItem {
  id: string;
  folder_id: string;
  user_id: string;
  kind: "heading" | "text" | "todo" | "video";
  position: number;
  link: string | null;
  title: string | null;
  body: string | null;
  todos: RawTodo[] | null;
  created_on: string;
  updated_on: string;
}

function countWords(text: string | null | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Returns every student-created note folder (`user_folders`) with its ordered
 * Notion-lite blocks (`user_folder_items`), student profile info, and aggregate
 * analytics for the admin dashboard.
 */
export async function GET(request: Request) {
  const check = await requireAdmin(request);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }
  const supabase = check.supabase;

  const { data: foldersData, error: foldersErr } = await supabase
    .from("user_folders")
    .select("id, user_id, name, color, created_on")
    .order("created_on", { ascending: false })
    .limit(1000);

  if (foldersErr) {
    if (tableMissing(foldersErr)) {
      return NextResponse.json({
        missing: true,
        summary: {
          total_folders: 0,
          unique_students: 0,
          total_blocks: 0,
          total_words: 0,
          blocks_by_kind: { heading: 0, text: 0, todo: 0, video: 0 },
          top_programs: [],
        },
        folders: [],
      });
    }
    return NextResponse.json({ error: foldersErr.message }, { status: 500 });
  }

  const folders = (foldersData ?? []) as RawFolder[];

  const { data: itemsData, error: itemsErr } = await supabase
    .from("user_folder_items")
    .select(
      "id, folder_id, user_id, kind, position, link, title, body, todos, created_on, updated_on",
    )
    .order("position", { ascending: true })
    .limit(5000);

  if (itemsErr && !tableMissing(itemsErr)) {
    return NextResponse.json({ error: itemsErr.message }, { status: 500 });
  }
  const items = (itemsData ?? []) as RawItem[];

  // Enrich with auth email and student profile details.
  const [{ users }, profilesRes] = await Promise.all([
    listAuthUsers({ perPage: 1000 }),
    supabase
      .from("profiles")
      .select("user_id, full_name, program, faculty, semester"),
  ]);

  const emailByUserId = new Map<string, string>();
  const authNameByUserId = new Map<string, string>();
  for (const u of users) {
    if (u.email) emailByUserId.set(u.id, u.email);
    if (u.full_name) authNameByUserId.set(u.id, u.full_name);
  }

  const profileByUserId = new Map<
    string,
    {
      full_name: string | null;
      program: string | null;
      faculty: string | null;
      semester: string | null;
    }
  >();
  if (!profilesRes.error && profilesRes.data) {
    for (const p of profilesRes.data) {
      profileByUserId.set(p.user_id, p);
    }
  }

  // Group items by folder_id
  const itemsByFolder = new Map<string, RawItem[]>();
  const blocksByKind = { heading: 0, text: 0, todo: 0, video: 0 };
  let totalWords = 0;

  for (const item of items) {
    const list = itemsByFolder.get(item.folder_id) ?? [];
    list.push(item);
    itemsByFolder.set(item.folder_id, list);

    if (item.kind in blocksByKind) {
      blocksByKind[item.kind] += 1;
    }
    totalWords += countWords(item.body) + countWords(item.title);
    if (Array.isArray(item.todos)) {
      for (const t of item.todos) {
        totalWords += countWords(t?.text);
      }
    }
  }

  const uniqueStudents = new Set<string>();
  const programCounts = new Map<string, number>();

  const enrichedFolders = folders.map((f) => {
    uniqueStudents.add(f.user_id);
    const prof = profileByUserId.get(f.user_id);
    const programLabel = prof?.program || prof?.faculty || "Unspecified";
    programCounts.set(programLabel, (programCounts.get(programLabel) ?? 0) + 1);

    const folderItems = itemsByFolder.get(f.id) ?? [];
    const kindCounts = { heading: 0, text: 0, todo: 0, video: 0 };
    let folderWords = 0;
    let latestUpdated = f.created_on;

    for (const it of folderItems) {
      if (it.kind in kindCounts) kindCounts[it.kind] += 1;
      folderWords += countWords(it.body) + countWords(it.title);
      if (Array.isArray(it.todos)) {
        for (const t of it.todos) folderWords += countWords(t?.text);
      }
      if (it.updated_on && it.updated_on > latestUpdated) {
        latestUpdated = it.updated_on;
      }
    }

    return {
      id: f.id,
      user_id: f.user_id,
      name: f.name,
      color: f.color,
      created_on: f.created_on,
      updated_on: latestUpdated,
      student_name:
        prof?.full_name || authNameByUserId.get(f.user_id) || "Unknown student",
      student_email: emailByUserId.get(f.user_id) || null,
      program: prof?.program || null,
      faculty: prof?.faculty || null,
      semester: prof?.semester || null,
      block_count: folderItems.length,
      word_count: folderWords,
      kind_counts: kindCounts,
      items: folderItems.map((it) => ({
        id: it.id,
        kind: it.kind,
        position: it.position,
        title: it.title,
        body: it.body,
        link: it.link,
        todos: Array.isArray(it.todos) ? it.todos : [],
        created_on: it.created_on,
        updated_on: it.updated_on,
      })),
    };
  });

  // Sort most recently updated note documents first.
  enrichedFolders.sort((a, b) => (b.updated_on > a.updated_on ? 1 : -1));

  const topPrograms = Array.from(programCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([program, count]) => ({ program, count }));

  return NextResponse.json({
    missing: false,
    summary: {
      total_folders: folders.length,
      unique_students: uniqueStudents.size,
      total_blocks: items.length,
      total_words: totalWords,
      blocks_by_kind: blocksByKind,
      top_programs: topPrograms,
    },
    folders: enrichedFolders,
  });
}
