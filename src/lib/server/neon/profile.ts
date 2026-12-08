import { normalizeForumSettings, settingsRecord } from "@/lib/forum-settings-model";
import { hostedMediaUrl } from "./profile-media";
import type { Pool } from "pg";
import { initials, normalizeUsername, usernameValidationError } from "@/lib/utils";
import type { UserPublic, UserRole } from "@/lib/types";

type Account = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type Profile = { name: string; username: string | null; bio: string; role: UserRole; has_avatar: boolean; has_banner: boolean };

export async function readOwnProfile(pool: Pool, account: Account): Promise<UserPublic> {
  const { rows: [profile] } = await pool.query<Profile>(
    `SELECT COALESCE(display_name, $2) AS name, username, bio, role,
            EXISTS (SELECT FROM sandbox_feed.profile_media WHERE profile_id = $1 AND kind = 'avatar') AS has_avatar,
            EXISTS (SELECT FROM sandbox_feed.profile_media WHERE profile_id = $1 AND kind = 'banner') AS has_banner
       FROM sandbox_feed.profiles WHERE id = $1 AND active`,
    [account.id, account.name],
  );
  if (!profile) throw new Error("Active forum profile missing");
  return {
    id: account.id, email: account.email, name: profile.name, username: profile.username ?? "", bio: profile.bio,
    avatar: initials(profile.name), avatarUrl: profile.has_avatar ? hostedMediaUrl(account.id, "avatar") : account.image ?? null,
    bannerUrl: profile.has_banner ? hostedMediaUrl(account.id, "banner") : null, bannerFit: null,
    avatarFrame: null, role: profile.role, isVip: profile.role !== "member", isVerified: false,
    interests: [], goals: [], seekingMentorship: false, offeringMentorship: false, mentorTopics: [],
    links: [], favoriteTracks: [], badgesUnlocked: [], badgeEquipped: null,
    createdAt: account.createdAt.toISOString(), updatedAt: account.updatedAt.toISOString(),
  };
}

export async function updateOwnProfile(pool: Pool, account: Account, input: Record<string, unknown>) {
  const entries = Object.entries(input);
  if (entries.length !== 1) return { status: 400, error: "Envie um campo do perfil por vez." } as const;
  const [[field, raw]] = entries;
  if (typeof raw !== "string") return { status: 400, error: "Valor inválido." } as const;
  let value = raw.trim();
  if (field === "username") {
    const error = usernameValidationError(value);
    if (error) return { status: 400, error } as const;
    value = normalizeUsername(value);
  } else if (field === "name" ? !value || value.length > 60 : field !== "bio" || value.length > 280) {
    return { status: 400, error: "Confira o tamanho e o campo informado." } as const;
  }
  if (value.includes("\0")) return { status: 400, error: "Valor inválido." } as const;
  try {
    const column = field === "name" ? "display_name" : field === "username" ? "username" : "bio";
    const result = await pool.query(
      `UPDATE sandbox_feed.profiles SET ${column} = $2 WHERE id = $1 AND active`,
      [account.id, value],
    );
    if (!result.rowCount) return { status: 403, error: "Perfil indisponível." } as const;
    return { status: 200, user: await readOwnProfile(pool, account) } as const;
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return { status: 409, error: "Esse @ já está em uso." } as const;
    throw error;
  }
}

type PublicProfile = {
  id: string;
  name: string;
  username: string | null;
  bio: string;
  image: string | null;
  has_avatar: boolean;
  has_banner: boolean;
};

export async function readPublicProfiles(pool: Pool, viewerId: string, id?: string, includeOwnedBlocks = false) {
  const { rows } = await pool.query<PublicProfile>(
    `SELECT profile.id, COALESCE(profile.display_name, account.name) AS name,
            profile.username, profile.bio, account.image,
            EXISTS (SELECT FROM sandbox_feed.profile_media WHERE profile_id = profile.id AND kind = 'avatar') AS has_avatar,
            EXISTS (SELECT FROM sandbox_feed.profile_media WHERE profile_id = profile.id AND kind = 'banner') AS has_banner
       FROM sandbox_feed.profiles AS profile
       JOIN public."user" AS account ON account.id = profile.id
       WHERE profile.active AND ($1::text IS NULL OR profile.id = $1)
         AND (NOT sandbox_feed.is_blocked_between($2, profile.id) OR ($3 AND EXISTS (
           SELECT FROM sandbox_feed.privacy_edges WHERE actor_id = $2 AND target_id = profile.id AND kind = 'block'
         )))
       ORDER BY profile.id LIMIT 200`,
    [id ?? null, viewerId, includeOwnedBlocks],
  );
  return rows;
}

export async function readOwnPreferences(pool: Pool, id: string) {
  const { rows: [profile] } = await pool.query<{ preferences: unknown }>(
    "SELECT preferences FROM sandbox_feed.profiles WHERE id = $1 AND active",
    [id],
  );
  return normalizeForumSettings(profile?.preferences);
}

export async function updateOwnPreferences(pool: Pool, id: string, input: Record<string, unknown>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [profile] } = await client.query<{ preferences: unknown }>(
      "SELECT preferences FROM sandbox_feed.profiles WHERE id = $1 AND active FOR UPDATE",
      [id],
    );
    if (!profile) {
      await client.query("ROLLBACK");
      return null;
    }
    const current = normalizeForumSettings(profile.preferences);
    const updated = normalizeForumSettings({
      ...current,
      ...input,
      notifications: { ...current.notifications, ...settingsRecord(input.notifications) },
      quietHours: { ...current.quietHours, ...settingsRecord(input.quietHours) },
    });
    await client.query("UPDATE sandbox_feed.profiles SET preferences = $2 WHERE id = $1", [id, JSON.stringify(updated)]);
    await client.query("COMMIT");
    return updated;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
