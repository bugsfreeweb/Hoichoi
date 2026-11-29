import { NextRequest, NextResponse } from "next/server";
import {
  getPostById,
  updatePost,
  updatePostStatus,
  deletePost,
  getClient,
  imagePublishConflict,
  listPostImages,
  nowIso,
  type PostUpdateFields,
} from "@hoichoi/db";
import type { PostStatus } from "@hoichoi/shared-types";
import { forbidden, requireApiRole } from "@/lib/auth";

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireApiRole("editor");
  if ("response" in guard) return guard.response;
  const user = guard.user;
  if (user.role !== "admin" && user.role !== "editor") return forbidden();

  const { id } = await ctx.params;
  const client = getClient();
  const post = await getPostById(id);
  if (!post) return NextResponse.json({ error: "post not found" }, { status: 404 });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }

  const fields: PostUpdateFields = {};
  const applied: string[] = [];

  const contentKeys = [
    "title_bn",
    "body_bn",
    "summary_bn",
    "category",
    "case_status",
    "published_at",
    "media_path",
  ] as const;
  for (const key of contentKeys) {
    if (!(key in body)) continue;
    const v = body[key];
    if (key === "summary_bn" || key === "published_at" || key === "media_path") {
      if (v === null || typeof v === "string") {
        (fields as Record<string, unknown>)[key] = v;
        applied.push(key);
      } else {
        return NextResponse.json({ error: `invalid ${key}` }, { status: 400 });
      }
    } else if (key === "case_status") {
      if (v === null || typeof v === "string") {
        (fields as Record<string, unknown>)[key] = v;
        applied.push(key);
      } else {
        return NextResponse.json({ error: "invalid case_status" }, { status: 400 });
      }
    } else if (typeof v === "string") {
      (fields as Record<string, unknown>)[key] = v;
      applied.push(key);
    } else {
      return NextResponse.json({ error: `invalid ${key}` }, { status: 400 });
    }
  }

  // A share-frame preference is an exact vocabulary, not a free string: a
  // typo must fail here rather than quietly leaving the old preview in place.
  if (body.social_share_aspect !== undefined) {
    if (body.social_share_aspect !== "4:5" && body.social_share_aspect !== "16:9") {
      return NextResponse.json(
        { error: "social_share_aspect must be 4:5 or 16:9" },
        { status: 400 },
      );
    }
    fields.social_share_aspect = body.social_share_aspect;
    applied.push("social_share_aspect");
  }

  // Social copy is optional and nullable: null means "use the article
  // title/summary". Count code points, because a Bengali cluster is often two
  // UTF-16 units and a raw `.length` cap would reject valid short copy.
  for (const [key, max] of [
    ["social_title", 160],
    ["social_description", 400],
  ] as const) {
    if (!(key in body)) continue;
    const v = body[key];
    if (v !== null && typeof v !== "string") {
      return NextResponse.json({ error: `invalid ${key}` }, { status: 400 });
    }
    const clean = typeof v === "string" ? v.trim() : null;
    if (clean && Array.from(clean).length > max) {
      return NextResponse.json(
        { error: `${key} must be at most ${max} characters` },
        { status: 400 },
      );
    }
    fields[key] = clean || null;
    applied.push(key);
  }

  // AI provenance travels with the same PATCH as the text it describes, so a
  // post can never claim or hide authorship in a second, forgettable request.
  if (typeof body.ai_assisted === "boolean") {
    fields.ai_assisted = body.ai_assisted;
    applied.push("ai_assisted");
  }  if (body.ai_prompt_version === null || typeof body.ai_prompt_version === "string") {
    fields.ai_prompt_version = body.ai_prompt_version as string | null;
    applied.push("ai_prompt_version");
  }

  // The Facebook decision is an editor's explicit choice, never a side effect of
  // publishing. Only the two directions an editor owns are accepted here;
  // `shared`/`failed`/`blocked` are written by the pipeline after a Graph call.
  if (body.facebook_share !== undefined) {
    if (body.facebook_share !== "queued" && body.facebook_share !== "none") {
      return NextResponse.json(
        { error: "facebook_share must be queued or none" },
        { status: 400 },
      );
    }
    if (body.facebook_share === "queued" && post.status !== "published") {
      // Only a published story has a public URL to share.
      return NextResponse.json(
        { error: "only a published story can be queued for Facebook" },
        { status: 409 },
      );
    }
    if (body.facebook_share === "queued" && (post as { archived_at?: string | null }).archived_at) {
      // An archived story keeps status 'published' but its page is gone; the
      // shared link would 404, which is worse than not sharing at all.
      return NextResponse.json(
        { error: "an archived story has no public page to share" },
        { status: 409 },
      );
    }
    fields.facebook_share = body.facebook_share;
    applied.push("facebook_share");
  }

  try {
    if (applied.length > 0) await updatePost(id, fields);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  let statusApplied: PostStatus | null = null;
  if (typeof body.status === "string") {
    const status = body.status as PostStatus;
    if (status === "published") {
      // A standing rejection on any image this post carries stops the publish.
      // The operator is told which picture and who rejected it, because "cannot
      // publish" without a subject is a wall, not an instruction.
      const gallery = await listPostImages(id).catch(() => []);
      const chosen = fields.media_path ?? post.media_path ?? null;
      const conflicts = await imagePublishConflict(id, [chosen, ...gallery.map((g) => g.path)]);
      if (conflicts.length > 0) {
        const first = conflicts[0]!;
        return NextResponse.json(
          {
            error: `ছবি অনুমোদিত নয়: ${first.path.split("/").pop() ?? first.path}${first.reason ? ` (${first.reason})` : ""} — ${first.reviewedBy}`,
            conflicts,
          },
          { status: 409 },
        );
      }
    }
    await updatePostStatus(id, status, { publishedAt: status === "published" });
    statusApplied = status;
  }

  await client.execute({
    sql: "INSERT INTO admin_actions (id, admin_user_id, action, target_table, target_id, details, created_at) VALUES (?, ?, ?, 'posts', ?, ?, ?)",
    args: [
      crypto.randomUUID(),
      user.user_id,
      "post.update",
      id,
      JSON.stringify({ fields: applied, status: statusApplied, by: user.email }),
      nowIso(),
    ],
  });

  return NextResponse.json({ ok: true, applied, status: statusApplied });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireApiRole("editor");
  if ("response" in guard) return guard.response;
  const user = guard.user;
  if (user.role !== "admin") return forbidden();

  const { id } = await ctx.params;
  const client = getClient();
  const post = await getPostById(id);
  if (!post) return NextResponse.json({ error: "post not found" }, { status: 404 });

  await deletePost(id, { actor: user.email, reason: "admin console delete" });
  await client.execute({
    sql: "INSERT INTO admin_actions (id, admin_user_id, action, target_table, target_id, details, created_at) VALUES (?, ?, ?, 'posts', ?, ?, ?)",
    args: [
      crypto.randomUUID(),
      user.user_id,
      "post.delete",
      id,
      JSON.stringify({ title_bn: post.title_bn, by: user.email }),
      nowIso(),
    ],
  });
  return NextResponse.json({ ok: true });
}