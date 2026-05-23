import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const BUCKET = "user-files";

// Permission capability matrix
function caps(permission: string) {
  const p = (permission || "view").toLowerCase();
  return {
    canView: ["view", "download", "contribute", "edit"].includes(p),
    canDownload: ["download", "contribute", "edit"].includes(p),
    canUpload: ["upload", "contribute", "edit"].includes(p),
    canDelete: p === "edit",
    isUploadOnly: p === "upload",
  };
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const contentType = req.headers.get("content-type") || "";
    let token = "";
    let password: string | undefined;
    let action: string | undefined;
    let uploadFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      token = String(form.get("token") || "");
      password = (form.get("password") as string) || undefined;
      action = (form.get("action") as string) || undefined;
      uploadFile = form.get("file") as File | null;
    } else {
      const body = await req.json();
      token = body.token;
      password = body.password;
      action = body.action;
    }

    if (!token) return jsonResponse({ error: "Missing token" }, 400);

    const { data: link, error } = await admin
      .from("share_links")
      .select("*")
      .eq("token", token)
      .maybeSingle();

    if (error || !link) return jsonResponse({ error: "Link not found" }, 404);

    if (link.expires_at && new Date(link.expires_at) < new Date()) {
      return jsonResponse({ error: "Link expired" }, 410);
    }

    if (link.password_hash) {
      if (!password) return jsonResponse({ requiresPassword: true }, 401);
      const hash = await sha256(password);
      if (hash !== link.password_hash) {
        return jsonResponse({ error: "Wrong password", requiresPassword: true }, 401);
      }
    }

    const c = caps(link.permission);

    // ===== Upload action (folder-only) =====
    if (action === "upload") {
      if (!c.canUpload) return jsonResponse({ error: "Upload not permitted" }, 403);
      if (!link.folder_id) return jsonResponse({ error: "Link is not a folder" }, 400);
      if (!uploadFile) return jsonResponse({ error: "No file" }, 400);

      // Cap upload size to 100MB to prevent abuse
      const MAX = 100 * 1024 * 1024;
      if (uploadFile.size > MAX) return jsonResponse({ error: "File too large (max 100MB)" }, 413);

      const safeName = uploadFile.name.replace(/[^\w.\-() ]+/g, "_").slice(0, 200);
      const path = `${link.owner_id}/shared/${link.folder_id}/${crypto.randomUUID()}-${safeName}`;
      const buf = new Uint8Array(await uploadFile.arrayBuffer());

      const { error: upErr } = await admin.storage.from(BUCKET).upload(path, buf, {
        contentType: uploadFile.type || "application/octet-stream",
        upsert: false,
      });
      if (upErr) return jsonResponse({ error: upErr.message }, 500);

      const { data: fileRow, error: insErr } = await admin.from("files").insert({
        owner_id: link.owner_id,
        folder_id: link.folder_id,
        name: safeName,
        size: uploadFile.size,
        mime_type: uploadFile.type || null,
        storage_path: path,
      }).select("id,name").single();
      if (insErr) return jsonResponse({ error: insErr.message }, 500);

      // Activity log
      await admin.from("activity").insert({
        owner_id: link.owner_id,
        action: "shared_upload",
        target_type: "file",
        target_id: fileRow.id,
        metadata: {
          folder_id: link.folder_id,
          token,
          name: safeName,
          size: uploadFile.size,
          via: "share_link",
        },
      });

      return jsonResponse({ ok: true, file: fileRow });
    }

    // ===== Track download =====
    if (action === "download") {
      if (!c.canDownload) return jsonResponse({ error: "Download not permitted" }, 403);
      await admin.from("share_links").update({
        download_count: (link.download_count ?? 0) + 1,
      }).eq("id", link.id);
      return jsonResponse({ ok: true });
    }

    // ===== View resolution =====
    await admin.from("share_links").update({
      view_count: (link.view_count ?? 0) + 1,
      last_viewed_at: new Date().toISOString(),
    }).eq("id", link.id);

    const capsOut = {
      canView: c.canView,
      canDownload: c.canDownload,
      canUpload: c.canUpload,
      canDelete: c.canDelete,
      isUploadOnly: c.isUploadOnly,
    };

    if (link.file_id) {
      const { data: file } = await admin.from("files").select("*").eq("id", link.file_id).maybeSingle();
      if (!file) return jsonResponse({ error: "File missing" }, 404);
      const { data: signed } = await admin.storage.from(BUCKET).createSignedUrl(file.storage_path, 60 * 60);
      return jsonResponse({
        type: "file",
        file: { id: file.id, name: file.name, size: file.size, mime_type: file.mime_type },
        url: signed?.signedUrl,
        permission: link.permission,
        caps: capsOut,
      });
    }

    if (link.folder_id) {
      const { data: folder } = await admin.from("folders").select("*").eq("id", link.folder_id).maybeSingle();

      // Upload-only links don't expose the file listing
      if (c.isUploadOnly) {
        return jsonResponse({
          type: "folder",
          folder: { id: folder?.id, name: folder?.name },
          files: [],
          permission: link.permission,
          caps: capsOut,
        });
      }

      const { data: files } = await admin.from("files").select("id,name,size,mime_type,storage_path,created_at")
        .eq("folder_id", link.folder_id).is("deleted_at", null).order("created_at", { ascending: false });
      const withUrls = await Promise.all((files ?? []).map(async (f) => {
        const { data: s } = await admin.storage.from(BUCKET).createSignedUrl(f.storage_path, 60 * 60);
        return { id: f.id, name: f.name, size: f.size, mime_type: f.mime_type, url: s?.signedUrl, created_at: f.created_at };
      }));
      return jsonResponse({
        type: "folder",
        folder: { id: folder?.id, name: folder?.name },
        files: withUrls,
        permission: link.permission,
        caps: capsOut,
      });
    }

    return jsonResponse({ error: "Invalid link" }, 400);
  } catch (e) {
    return jsonResponse({ error: String(e) }, 500);
  }
});
