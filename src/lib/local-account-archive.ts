import type { PostReport } from "./report-store";
import type { Comment, Post, UserPublic } from "./types";

const reportReasons: ReadonlySet<string> = new Set(["spam", "abuse", "hate", "nsfw", "misinfo", "other"]);

/** Own browser-local reports only. Do not copy targets, notes or reporter details into the history view. */
export function ownLocalReportHistory(userId: string, reports: readonly PostReport[]) {
  if (!userId) return [];
  return reports.flatMap((report) => {
    if (report.reporterId !== userId || !reportReasons.has(report.reason)) return [];
    const timestamp = Date.parse(report.createdAt);
    if (!Number.isFinite(timestamp)) return [];
    return [{ id: report.id, reason: report.reason, createdAt: new Date(timestamp).toISOString() }];
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// Explicitly strip the browser's raw media encodings from free text, as well as
// never copying separate image, GIF, file, link, credential or storage fields.
function exportText(value: string | null | undefined) {
  return typeof value === "string"
    ? value.replace(/\b(?:data:[^\s]+|blob:[^\s]+)/gi, "[anexo local omitido]")
    : "";
}

type Snapshot = {
  user: Pick<UserPublic, "id" | "name" | "username" | "bio" | "createdAt" | "updatedAt">;
  posts: readonly Post[];
  comments: readonly Comment[];
  reports: readonly PostReport[];
};

/** Serialize only the author-owned fields explicitly listed here. */
export function buildLocalAccountArchive({ user, posts, comments, reports }: Snapshot, exportedAt: string) {
  if (!user.id) throw new Error("Perfil local não identificado.");
  return {
    format: "nullysh-account-local-v1",
    exportedAt,
    scope: "browser-local",
    profile: {
      name: exportText(user.name),
      username: exportText(user.username),
      bio: exportText(user.bio),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    posts: posts.filter((post) => post.authorId === user.id).map((post) => ({
      id: post.id,
      title: exportText(post.title),
      content: exportText(post.content),
      createdAt: post.createdAt,
    })),
    comments: comments.filter((comment) => comment.authorId === user.id).map((comment) => ({
      id: comment.id,
      content: exportText(comment.content),
      createdAt: comment.createdAt,
    })),
    reports: ownLocalReportHistory(user.id, reports).map(({ reason, createdAt }) => ({ reason, createdAt })),
  };
}

