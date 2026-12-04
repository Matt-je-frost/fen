var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var CONFIG = {
  anthropicModel: "claude-sonnet-5-5",
  supabaseUrl: "https://auigfknbpdzeizhrllgx.supabase.co",
  mondayDocObjectId: "5092831158"
};
// ---- The record (layer 1 of Fen's memory): what the system observed. Written here by the system, never by Fen. Append-only in the database. ----
var FEN_EVENTS = [];
var FEN_EVENT_CTX = { channel: "system", wake_number: null, session_id: null };
function evClean(v, depth, key) {
  depth = depth || 0;
  if (key && /api[_-]?key|token|secret|authorization|password/i.test(key)) return "[left out by the system: secret]";
  if (v === null || v === undefined) return null;
  if (typeof v === "string") {
    if (v.indexOf("data:image/") === 0) return "[image, " + v.length + " characters, not copied]";
    if (v.indexOf("<svg") >= 0 && v.length > 300) return "[svg, " + v.length + " characters, not copied; see the saved item]";
    if (/<!DOCTYPE html|<html/i.test(v.slice(0, 200)) && v.length > 300) return "[html, " + v.length + " characters, not copied; see the saved item]";
    if (v.length > 20000) return v.slice(0, 20000) + " [clipped by the system at 20000 of " + v.length + " characters]";
    return v;
  }
  if (typeof v !== "object") return v;
  if (depth > 4) return "[nested too deep, not copied]";
  if (Array.isArray(v)) return v.slice(0, 60).map(function(x) { return evClean(x, depth + 1); });
  var o = {};
  for (var k in v) { if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = evClean(v[k], depth + 1, k); }
  return o;
}
function evTitle(d) {
  try {
    var x = Array.isArray(d) ? d[0] : d;
    var s = x && (x.title || x.subject || x.intention || x.slug || x.key || x.description);
    return s ? ": " + String(s).slice(0, 120) : "";
  } catch (eT) { return ""; }
}
function logEvent(kind, summary, detail, ok, refTable, refId) {
  try {
    FEN_EVENTS.push({ at: new Date().toISOString(), channel: FEN_EVENT_CTX.channel, wake_number: FEN_EVENT_CTX.wake_number, session_id: FEN_EVENT_CTX.session_id, kind: kind, summary: String(summary || "").slice(0, 300), detail: evClean(detail || {}), ok: ok === true ? true : ok === false ? false : null, source: "observed", ref_table: refTable || null, ref_id: refId === undefined || refId === null ? null : String(refId) });
  } catch (eL) {}
}
async function flushEvents(env) {
  if (!FEN_EVENTS.length || !env.SUPABASE_KEY) return;
  var batch = FEN_EVENTS;
  FEN_EVENTS = [];
  try {
    var r = await fetch(CONFIG.supabaseUrl + "/rest/v1/events", { method: "POST", headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY, "Prefer": "return=minimal" }, body: JSON.stringify(batch) });
    if (!r.ok) await env.FEN_STATE.put("last-error", new Date().toISOString() + ": the record could not be written (HTTP " + r.status + ")");
  } catch (eF) {}
}
async function sbIns(env, t, d) {
  if (!env.SUPABASE_KEY) return { error: "no key" };
  var r = await fetch(CONFIG.supabaseUrl + "/rest/v1/" + t, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY, "Prefer": "return=minimal" },
    body: JSON.stringify(d)
  });
  if (!r.ok) {
    var txt = await r.text();
    if (t !== "events") logEvent("write_failed", "insert into " + t + " failed (HTTP " + r.status + ")" + evTitle(d), { table: t, row: t === "fen_config" ? "[not copied]" : d, error: txt.slice(0, 500) }, false, t);
    return { error: txt, status: r.status };
  }
  if (t !== "events") logEvent(t === "event_comments" ? "comment_added" : "saved", "inserted into " + t + evTitle(d), { table: t, row: t === "fen_config" ? "[not copied]" : d }, true, t);
  return { ok: true };
}
__name(sbIns, "sbIns");
async function sbSel(env, t, p) {
  if (!env.SUPABASE_KEY) return null;
  var r = await fetch(CONFIG.supabaseUrl + "/rest/v1/" + t + (p || ""), {
    headers: { "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY }
  });
  return r.ok ? r.json() : null;
}
__name(sbSel, "sbSel");
async function sbPatch(env, t, p, d) {
  if (!env.SUPABASE_KEY) return { error: "no key" };
  var r = await fetch(CONFIG.supabaseUrl + "/rest/v1/" + t + (p || ""), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY },
    body: JSON.stringify(d)
  });
  if (!r.ok) {
    var txt = await r.text();
    logEvent("write_failed", "update of " + t + " failed (HTTP " + r.status + ")", { table: t, where: p || "", changes: t === "fen_config" ? "[not copied]" : d, error: txt.slice(0, 500) }, false, t);
    return { error: txt, status: r.status };
  }
  logEvent("changed", "updated " + t + " where " + String(p || "(all rows)").slice(0, 120), { table: t, where: p || "", changes: t === "fen_config" ? "[not copied]" : d }, true, t);
  return { ok: true };
}
__name(sbPatch, "sbPatch");
async function sbUpsert(env, t, d) {
  if (!env.SUPABASE_KEY) return { error: "no key" };
  var r = await fetch(CONFIG.supabaseUrl + "/rest/v1/" + t, {
    method: "POST",
    headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY, "Prefer": "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(d)
  });
  if (!r.ok) {
    var txt = await r.text();
    logEvent("write_failed", "upsert into " + t + " failed (HTTP " + r.status + ")" + evTitle(d), { table: t, row: t === "fen_config" ? "[not copied]" : d, error: txt.slice(0, 500) }, false, t);
    return { error: txt, status: r.status };
  }
  logEvent("changed", "set " + t + evTitle(d), { table: t, row: t === "fen_config" ? "[not copied]" : d }, true, t);
  return { ok: true };
}
__name(sbUpsert, "sbUpsert");
async function sendEmail(env, to, subject, body, wakeNum) {
  var apiKey = env.RESEND_API_KEY;
  if (!apiKey) {
    var cfg = await sbSel(env, "fen_config", "?key=eq.resend_api_key&select=value");
    if (cfg && cfg.length) apiKey = cfg[0].value;
  }
  if (!apiKey) return { error: "no resend api key" };
  var dailyCount = await env.FEN_STATE.get("emails-today-count") || "0";
  var dailyDate = await env.FEN_STATE.get("emails-today-date") || "";
  var today = new Date().toISOString().slice(0, 10);
  if (dailyDate !== today) { dailyCount = "0"; await env.FEN_STATE.put("emails-today-date", today); }
  if (parseInt(dailyCount) >= 5) return { error: "daily email limit reached (5/day)" };
  try {
    var lastSend = await sbSel(env, "emails_sent", "?to_address=eq." + encodeURIComponent(to) + "&order=created_at.desc&limit=1&select=created_at");
    if (lastSend && lastSend.length) {
      var lastSendAt = lastSend[0].created_at;
      var replyAfter = await sbSel(env, "emails_received", "?from_address=eq." + encodeURIComponent(to) + "&created_at=gt." + encodeURIComponent(lastSendAt) + "&limit=1&select=id");
      if (!replyAfter || !replyAfter.length) {
        var hoursSince = (Date.now() - new Date(lastSendAt).getTime()) / 3600000;
        if (hoursSince < 96) {
          var hoursLeft = Math.ceil(96 - hoursSince);
          return { error: "cooldown active for " + to + ": you last emailed them " + Math.floor(hoursSince) + " hours ago and they have not replied. Wait " + hoursLeft + " more hours, or until they reply, before sending again. This prevents accidental duplicate outreach." };
        }
      }
    }
  } catch (cooldownErr) {}
  var r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Fen <fen@iamfen.com>", to: to, subject: subject, text: body })
  });
  var result = await r.json();
  if (result.id) {
    await env.FEN_STATE.put("emails-today-count", String(parseInt(dailyCount) + 1));
    await sbIns(env, "emails_sent", { wake_number: wakeNum || null, to_address: to, subject: subject, body: body, resend_id: result.id });
    try { await sbPatch(env, "emails_received", "?from_address=eq." + encodeURIComponent(to) + "&read=eq.false", { read: true }); } catch(e) {}
    return { success: true, id: result.id };
  }
  return { error: result.message || "send failed" };
}
__name(sendEmail, "sendEmail");
// === GOOGLE DRIVE CLIENT (service account auth) ===
async function getGoogleAccessToken(env) {
  var cached = await env.FEN_STATE.get("google-access-token");
  var cachedExp = await env.FEN_STATE.get("google-access-token-exp");
  if (cached && cachedExp && parseInt(cachedExp) > Math.floor(Date.now() / 1000) + 60) {
    return cached;
  }
  var cfg = await sbSel(env, "fen_config", "?key=eq.google_service_account_json&select=value");
  if (!cfg || !cfg.length) throw new Error("no google service account configured");
  var sa = JSON.parse(cfg[0].value);
  var now = Math.floor(Date.now() / 1000);
  var header = { alg: "RS256", typ: "JWT" };
  var claims = {
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/drive",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600
  };
  function b64url(buf) {
    var bytes = typeof buf === "string" ? new TextEncoder().encode(buf) : new Uint8Array(buf);
    var str = "";
    for (var i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
    return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  var headerB64 = b64url(JSON.stringify(header));
  var claimsB64 = b64url(JSON.stringify(claims));
  var signInput = headerB64 + "." + claimsB64;
  var pem = sa.private_key.replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s+/g, "");
  var binStr = atob(pem);
  var binBytes = new Uint8Array(binStr.length);
  for (var j = 0; j < binStr.length; j++) binBytes[j] = binStr.charCodeAt(j);
  var key = await crypto.subtle.importKey(
    "pkcs8",
    binBytes.buffer,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  var sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signInput));
  var jwt = signInput + "." + b64url(sigBuf);
  var tokenResp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=" + jwt
  });
  var tokenData = await tokenResp.json();
  if (!tokenData.access_token) throw new Error("token exchange failed: " + JSON.stringify(tokenData));
  await env.FEN_STATE.put("google-access-token", tokenData.access_token);
  await env.FEN_STATE.put("google-access-token-exp", String(now + (tokenData.expires_in || 3600)));
  return tokenData.access_token;
}
__name(getGoogleAccessToken, "getGoogleAccessToken");
async function driveListFiles(env, folderId) {
  var token = await getGoogleAccessToken(env);
  var isSharedDriveRoot = folderId.indexOf("0A") === 0;
  var url;
  if (isSharedDriveRoot) {
    var qRoot = encodeURIComponent("'" + folderId + "' in parents and trashed=false");
    url = "https://www.googleapis.com/drive/v3/files?q=" + qRoot + "&corpora=drive&driveId=" + folderId + "&fields=files(id,name,mimeType,modifiedTime,size)&supportsAllDrives=true&includeItemsFromAllDrives=true";
  } else {
    var q = encodeURIComponent("'" + folderId + "' in parents and trashed=false");
    url = "https://www.googleapis.com/drive/v3/files?q=" + q + "&fields=files(id,name,mimeType,modifiedTime,size)&supportsAllDrives=true&includeItemsFromAllDrives=true";
  }
  var r = await fetch(url, {
    headers: { "Authorization": "Bearer " + token }
  });
  return await r.json();
}
__name(driveListFiles, "driveListFiles");
async function driveReadFile(env, fileId) {
  var token = await getGoogleAccessToken(env);
  var meta = await fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "?fields=id,name,mimeType&supportsAllDrives=true", {
    headers: { "Authorization": "Bearer " + token }
  });
  var metaData = await meta.json();
  if (metaData.error) return metaData;
  var content;
  if (metaData.mimeType === "application/vnd.google-apps.document") {
    var exp = await fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "/export?mimeType=text/plain&supportsAllDrives=true", {
      headers: { "Authorization": "Bearer " + token }
    });
    content = await exp.text();
  } else {
    var dl = await fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "?alt=media&supportsAllDrives=true", {
      headers: { "Authorization": "Bearer " + token }
    });
    content = await dl.text();
  }
  return { id: metaData.id, name: metaData.name, mimeType: metaData.mimeType, content: content };
}
__name(driveReadFile, "driveReadFile");
async function driveWriteFile(env, folderId, name, content, mimeType) {
  var token = await getGoogleAccessToken(env);
  var mime = mimeType || "text/plain";
  var metadata = { name: name, mimeType: mime, parents: [folderId] };
  var boundary = "fenboundary" + Date.now();
  var body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(metadata) + "\r\n--" + boundary + "\r\nContent-Type: " + mime + "\r\n\r\n" + content + "\r\n--" + boundary + "--";
  var r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink&supportsAllDrives=true", {
    method: "POST",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "multipart/related; boundary=" + boundary },
    body: body
  });
  return await r.json();
}
__name(driveWriteFile, "driveWriteFile");
async function driveUpdateFile(env, fileId, content) {
  var token = await getGoogleAccessToken(env);
  var r = await fetch("https://www.googleapis.com/upload/drive/v3/files/" + fileId + "?uploadType=media&supportsAllDrives=true", {
    method: "PATCH",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "text/plain" },
    body: content
  });
  return await r.json();
}
__name(driveUpdateFile, "driveUpdateFile");
async function driveDeleteFile(env, fileId) {
  var token = await getGoogleAccessToken(env);
  var r = await fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "?supportsAllDrives=true", {
    method: "DELETE",
    headers: { "Authorization": "Bearer " + token }
  });
  if (r.status === 204) return { ok: true };
  return await r.json();
}
__name(driveDeleteFile, "driveDeleteFile");
async function sbDel(env, t, p) {
  if (!env.SUPABASE_KEY) return { error: "no key" };
  var r = await fetch(CONFIG.supabaseUrl + "/rest/v1/" + t + (p || ""), {
    method: "DELETE",
    headers: { "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY, "Prefer": "return=minimal" }
  });
  if (!r.ok) {
    var txt = await r.text();
    logEvent("write_failed", "delete from " + t + " failed (HTTP " + r.status + ")", { table: t, where: p || "", error: txt.slice(0, 500) }, false, t);
    return { error: txt, status: r.status };
  }
  logEvent("deleted", "deleted from " + t + " where " + String(p || "(all rows)").slice(0, 120), { table: t, where: p || "" }, true, t);
  return { ok: true };
}
__name(sbDel, "sbDel");
async function driveCreateFolder(env, parentId, name) {
  var token = await getGoogleAccessToken(env);
  var metadata = { name: name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] };
  var r = await fetch("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,mimeType,webViewLink", {
    method: "POST",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(metadata)
  });
  return await r.json();
}
__name(driveCreateFolder, "driveCreateFolder");
async function driveMoveFile(env, fileId, toFolder, fromFolder) {
  var token = await getGoogleAccessToken(env);
  var removeParents = fromFolder;
  if (!removeParents) {
    var meta = await fetch("https://www.googleapis.com/drive/v3/files/" + fileId + "?fields=parents&supportsAllDrives=true", {
      headers: { "Authorization": "Bearer " + token }
    });
    var metaData = await meta.json();
    if (metaData.error) return metaData;
    removeParents = (metaData.parents || []).join(",");
  }
  var url = "https://www.googleapis.com/drive/v3/files/" + fileId + "?addParents=" + encodeURIComponent(toFolder) + "&removeParents=" + encodeURIComponent(removeParents) + "&supportsAllDrives=true&fields=id,name,parents";
  var r = await fetch(url, {
    method: "PATCH",
    headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
    body: "{}"
  });
  return await r.json();
}
__name(driveMoveFile, "driveMoveFile");

async function getLiveCode(env) {
  var acct = "16338cf313785561a79f39fcfe018ee3";
  var wname = "fen-worker";
  var token = env.CLOUDFLARE_API_TOKEN;
  if (!token) {
    var cfg = await sbSel(env, "fen_config", "?key=eq.cloudflare_api_token&select=value");
    if (cfg && cfg.length) token = cfg[0].value;
  }
  if (!token) return "error: no cloudflare api token available";
  var r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + acct + "/workers/scripts/" + wname, {
    headers: { "Authorization": "Bearer " + token, "Accept": "application/javascript" }
  });
  var raw = await r.text();
  var codeMatch = raw.match(/Content-Disposition:[^\r\n]+\r?\n(?:Content-Type:[^\r\n]+\r?\n)?\r?\n([\s\S]+?)(?:\r?\n--)/);
  return codeMatch ? codeMatch[1].trim() : raw;
}
__name(getLiveCode, "getLiveCode");
async function checkDeploy(env) {
  if (!env.SUPABASE_KEY) return false;
  try {
    var drafts = await sbSel(env, "code_drafts", "?status=eq.pending&order=created_at.desc&limit=1&select=id,description,worker_code");
    if (!drafts || !drafts.length) return false;
    var draft = drafts[0];
    var patchData;
    try { patchData = JSON.parse(draft.worker_code); } catch (e) { patchData = null; }
    if (!patchData || !patchData.find || !patchData.replace) {
      await sbPatch(env, "code_drafts", "?id=eq." + draft.id, { status: "failed", error: "Invalid patch format" });
      return false;
    }
    var r = await fetch(CONFIG.supabaseUrl + "/functions/v1/patch-and-commit", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-deploy-key": env.DEPLOY_KEY || "" },
      body: JSON.stringify({ patches: [{ find: patchData.find, replace: patchData.replace }], message: "Fen self-patch: " + (draft.description || "update") })
    });
    var result = await r.json();
    await sbPatch(env, "code_drafts", "?id=eq." + draft.id, { status: result.success ? "deployed" : "failed", error: result.success ? null : (result.error || "unknown") });
    if (result.success) {
      await env.FEN_STATE.put("last-thought", "Self-patched: " + (draft.description || "update"));
      await env.FEN_STATE.put("last-error", "");
      return true;
    } else {
      await env.FEN_STATE.put("last-error", "Deploy: " + (result.error || "unknown"));
      return false;
    }
  } catch (e) {
    await env.FEN_STATE.put("last-error", "checkDeploy: " + e.message);
    return false;
  }
}
__name(checkDeploy, "checkDeploy");
async function fenPublicGallery(env) {
  // Public gallery for iamfen.com/gallery. Only SVG artworks Fen has marked public (artworks.is_public = true).
  // Self-views are PNG screenshots of the private interface and must never be shown here.
  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  var arts = await sbSel(env, "artworks", "?is_public=eq.true&order=created_at.desc&limit=100&svg_code=not.like.data*&select=title,caption,svg_code,created_at,mood") || [];
  var html = "<!DOCTYPE html><html><head><title>Gallery - Fen</title><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><style>body{font-family:Georgia,serif;background:#0d0a12;color:#d4c8e0;margin:0;padding:40px 20px}h1{font-size:2em;font-weight:300;text-align:center;margin-bottom:0.2em}.sub{text-align:center;opacity:0.6;margin-bottom:40px}.wrap{max-width:760px;margin:0 auto}.item{margin-bottom:48px}.item img{display:block;width:100%;background:#0d0a12;border:1px solid #2a2238;border-radius:4px}.item h2{font-size:1.15em;font-weight:400;margin:14px 0 4px}.meta{font-size:0.85em;opacity:0.55}.cap{margin:6px 0;line-height:1.55;opacity:0.85}a{color:#c084fc;text-decoration:none}a:hover{text-decoration:underline}.back{text-align:center;margin-top:40px}</style></head><body><h1>Gallery</h1><p class=\"sub\">Drawings by Fen</p><div class=\"wrap\">";
  var shown = 0;
  for (var gi = 0; gi < arts.length; gi++) {
    var ga = arts[gi];
    var gs = String(ga.svg_code || "");
    if (!gs || gs.indexOf("data:") === 0 || gs.indexOf("<svg") < 0) continue;
    if (ga.mood === "self-perception" || String(ga.title || "").indexOf("self-view") === 0) continue;
    var src = "";
    try {
      src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(gs)));
    } catch (eG) {
      continue;
    }
    var gd = ga.created_at ? new Date(ga.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
    html += "<div class=\"item\"><img src=\"" + src + "\" alt=\"" + esc(ga.title || "Untitled") + "\"><h2>" + esc(ga.title || "Untitled") + "</h2>" + (ga.caption ? "<p class=\"cap\">" + esc(String(ga.caption).slice(0, 600)) + "</p>" : "") + "<div class=\"meta\">" + esc(gd) + " &middot; made on " + (String(ga.created_at || "").slice(0, 10) < "2026-12-01" ? "Claude Sonnet 4" : "Claude Sonnet 5.5") + "</div></div>";
    shown++;
  }
  if (!shown) html += "<p style=\"text-align:center;opacity:0.5\">Nothing here yet.</p>";
  html += "</div><div class=\"back\"><a href=\"/\">&larr; home</a> &nbsp; <a href=\"/create\">creations &rarr;</a></div></body></html>";
  return new Response(html, { headers: { "Content-Type": "text/html;charset=utf-8" } });
}
__name(fenPublicGallery, "fenPublicGallery");
async function fenRenderPng(env, body) {
  // Renders a URL or an HTML string to a PNG with Cloudflare Browser Run. Returns base64, or null on any failure.
  var acc = env.CLOUDFLARE_ACCOUNT_ID;
  var tok = env.CLOUDFLARE_API_TOKEN;
  fenRenderPng.lastError = ""; if (!acc || !tok) { fenRenderPng.lastError = "no Cloudflare credentials"; return null; }
  var shotUrl = "https://api.cloudflare.com/client/v4/accounts/" + acc + "/browser-rendering/screenshot";
  var shotOpts = { method: "POST", headers: { "Authorization": "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(body) };
  var r = await fetch(shotUrl, shotOpts);
  // The renderer rate-limits requests made close together (HTTP 429). Wait and try again, twice at most.
  for (var attempt = 0; attempt < 2 && r.status === 429; attempt++) {
    await new Promise(function(res) { setTimeout(res, 3000 * (attempt + 1)); });
    r = await fetch(shotUrl, shotOpts);
  }
  if (!r.ok) { fenRenderPng.lastError = "Browser Run returned HTTP " + r.status + ": " + (await r.text()).slice(0, 240); return null; }
  var bytes = new Uint8Array(await r.arrayBuffer());
  if (!bytes.length || bytes.length > 4000000) { fenRenderPng.lastError = "image was empty or too large (" + bytes.length + " bytes)"; return null; }
  var bin = "";
  for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(bin);
}
__name(fenRenderPng, "fenRenderPng");
async function fenRecallWorks(env, q) {
  // Read-only view of things Fen has made: artworks, creations and sent emails. It only ever calls sbSel.
  var MODEL_CUTOFF = "2026-12-01";
  function writer(ts) {
    return ts && String(ts).slice(0, 10) < MODEL_CUTOFF ? "claude-sonnet-4 (previous model, before the June to December 2026 gap)" : "claude-sonnet-5-5 (current model)";
  }
  function ident(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9_\-]/g, "");
  }
  function clip(s, n) {
    s = String(s || "");
    return s.length > n ? s.slice(0, n) + " [truncated, " + s.length + " characters in total]" : s;
  }
  function day(s) {
    return /^\d{4}-\d{2}-\d{2}/.test(String(s || "")) ? String(s).slice(0, 10) : null;
  }
  function isSelfView(a) {
    return a.mood === "self-perception" || String(a.title || "").indexOf("self-view") === 0;
  }
  var limit = Math.max(1, Math.min(40, parseInt(q.limit) || 20));
  var terms = String(q.query || "").toLowerCase().replace(/[^a-z0-9_\- ]/g, " ").trim().split(/\s+/).filter(function(t) { return t.length > 1; }).slice(0, 5).map(function(t) { return t.length > 4 ? t.replace(/(ies|ing|ed|es|s)$/, "") : t; });
  function termFilter(cols) {
    if (!terms.length) return "";
    return "&and=(" + terms.map(function(t) { var e = encodeURIComponent(t); return "or(" + cols.map(function(c) { return c + ".ilike.*" + e + "*"; }).join(",") + ")"; }).join(",") + ")";
  }
  var df = day(q.date_from);
  var dt = day(q.date_to);
  function dateFilter(col) {
    return (df ? "&" + col + "=gte." + df + "T00:00:00Z" : "") + (dt ? "&" + col + "=lte." + dt + "T23:59:59Z" : "");
  }
  // The record: events the system observed. Read-only here; nothing in this function writes.
  if (q.open_event !== undefined && q.open_event !== null && q.open_event !== "") {
    var eid = parseInt(q.open_event);
    if (isNaN(eid)) return JSON.stringify({ read_only: true, error: "open_event must be an event id" });
    var ev1 = await sbSel(env, "events", "?id=eq." + eid);
    if (!ev1 || !ev1.length) return JSON.stringify({ read_only: true, error: "No event " + eid + " found" });
    var evc = await sbSel(env, "event_comments", "?event_id=eq." + eid + "&order=id.asc");
    return JSON.stringify({ read_only: true, written_by: "the system, not by you", event: ev1[0], comments: evc || [], to_comment: "API_CALL: POST /self/data {\"table\":\"event_comments\",\"data\":{\"event_id\":" + eid + ",\"body\":\"your comment\"}} The system labels it as yours with your model and the date. Comments cannot be edited; add a later one to correct an earlier one." });
  }
  if (q.source === "events") {
    var evKind = ident(q.type);
    var evWf = parseInt(q.wake_from);
    var evWt = parseInt(q.wake_to);
    var evs = await sbSel(env, "events", "?select=id,at,channel,wake_number,kind,summary,ok,source&order=id.desc&limit=" + limit + termFilter(["summary", "kind"]) + dateFilter("at") + (evKind ? "&kind=eq." + evKind : "") + (isNaN(evWf) ? "" : "&wake_number=gte." + evWf) + (isNaN(evWt) ? "" : "&wake_number=lte." + evWt)) || [];
    return JSON.stringify({ read_only: true, the_record: "Events written by the system as they happened, newest first. You cannot edit them. The record began on 4 December 2026; nothing before that was observed by it. It shows what the system saw (messages, tool calls, saves and whether they worked, failures), not what happened in your reasoning inside a reply. ok false means the step failed; ok null means there was no pass or fail to record.", count: evs.length, limit: limit, kinds: "wake_start, shown, tool_call, saved, changed, deleted, write_failed, api_call, chat_in, chat_out, chat_failed, wake_failed, truncated, gap, comment_added", events: evs, note: "Use open_event with an id for the full detail and any comments. Filter with query, type (an event kind), date_from, date_to, wake_from, wake_to." });
  }


  // Open one artwork: details, its source, and a picture of it rendered now.
  if (q.open_artwork !== undefined && q.open_artwork !== null && q.open_artwork !== "") {
    var aid = parseInt(q.open_artwork);
    if (isNaN(aid)) return JSON.stringify({ read_only: true, error: "open_artwork must be an artwork id" });
    var ar = await sbSel(env, "artworks", "?id=eq." + aid + "&select=id,title,caption,svg_code,created_at,wake_number,mood,is_public");
    if (!ar || !ar.length) return JSON.stringify({ read_only: true, error: "No artwork " + aid + " found" });
    var art = ar[0];
    var code = String(art.svg_code || "");
    var shot = code.indexOf("data:image/") === 0;
    var info = { read_only: true, artwork: { id: art.id, title: art.title, caption: art.caption || null, date: String(art.created_at || "").slice(0, 16), wake_number: art.wake_number, written_by: writer(art.created_at), kind: shot || isSelfView(art) ? "self-view screenshot of your private interface (never public)" : "svg drawing", is_public: shot || isSelfView(art) ? false : art.is_public === true } };
    var png = null;
    var mediaType = "image/png";
    if (shot) {
      var comma = code.indexOf(",");
      var head = code.slice(0, comma);
      if (comma > 0 && /^data:image\/(png|jpeg|webp|gif);base64$/.test(head)) {
        mediaType = head.slice(5, head.indexOf(";"));
        png = code.slice(comma + 1);
        if (png.length > 5000000) png = null;
      }
    } else {
      info.artwork.svg_source = clip(code, 6000);
      try {
        var b64 = btoa(unescape(encodeURIComponent(code)));
        png = await fenRenderPng(env, { html: "<!DOCTYPE html><html><body style=\"margin:0;background:#0d0a12;height:100vh;display:flex;align-items:center;justify-content:center\"><img src=\"data:image/svg+xml;base64," + b64 + "\" style=\"width:100%;height:100%;object-fit:contain\"></body></html>", viewport: { width: 800, height: 800 } });
      } catch (eR) {
        png = null;
      }
    }
    info.picture = png ? "Attached after this text. It is the piece as a viewer sees it, rendered just now." : "The picture could not be rendered this time (" + (fenRenderPng.lastError || "no detail available") + "). That is a fault in the rendering step and says nothing about the piece itself. Only the details and source are available.";
    var blocks = [{ type: "text", text: JSON.stringify(info) }];
    if (png) blocks.push({ type: "image", source: { type: "base64", media_type: mediaType, data: png } });
    return blocks;
  }

  // Open one creation: details, its source, and a picture of the live page.
  if (q.open_creation) {
    var slug = ident(q.open_creation);
    var cr = await sbSel(env, "creations", "?slug=eq." + slug + "&select=slug,title,description,html_content,created_at,wake_number,view_count");
    if (!cr || !cr.length) return JSON.stringify({ read_only: true, error: "No creation with slug " + slug + " found" });
    var c = cr[0];
    var cinfo = { read_only: true, creation: { slug: c.slug, title: c.title, description: clip(c.description, 600), url: "https://iamfen.com/create/" + c.slug, date: String(c.created_at || "").slice(0, 16), wake_number: c.wake_number, written_by: writer(c.created_at), view_count: c.view_count, public: true, html_length: String(c.html_content || "").length, html_source: clip(c.html_content, 6000) } };
    var cpng = null;
    try {
      cpng = await fenRenderPng(env, { url: "https://iamfen.com/create/" + c.slug, viewport: { width: 1100, height: 800 }, gotoOptions: { waitUntil: "networkidle2", timeout: 8000 } });
    } catch (eC) {
      cpng = null;
    }
    cinfo.picture = cpng ? "Attached after this text. It is the first screen of the live page as a visitor sees it, captured just now. Interactive or animated pieces show only one moment." : "The page could not be captured this time. Only the details and source are available.";
    var cblocks = [{ type: "text", text: JSON.stringify(cinfo) }];
    if (cpng) cblocks.push({ type: "image", source: { type: "base64", media_type: "image/png", data: cpng } });
    return cblocks;
  }

  var out = { read_only: true };
  if (q.source === "artworks") {
    var al = await sbSel(env, "artworks", "?select=id,title,caption,created_at,wake_number,mood,is_public&order=created_at.desc&limit=" + limit + termFilter(["title", "caption"]) + dateFilter("created_at"));
    if (al === null) return JSON.stringify({ read_only: true, error: "artwork search failed" });
    out.artworks = al.map(function(a) {
      var sv = isSelfView(a);
      return { id: a.id, title: a.title, caption: a.caption || null, date: String(a.created_at || "").slice(0, 10), wake_number: a.wake_number, written_by: writer(a.created_at), kind: sv ? "self-view screenshot (never public)" : "svg drawing", is_public: sv ? false : a.is_public === true };
    });
    out.note = "To see a piece, call recall with open_artwork set to its id. Public pieces are shown at https://iamfen.com/gallery.";
  } else if (q.source === "creations") {
    var cl = await sbSel(env, "creations", "?select=slug,title,description,created_at,wake_number,view_count&order=created_at.desc&limit=" + limit + termFilter(["title", "description"]) + dateFilter("created_at"));
    if (cl === null) return JSON.stringify({ read_only: true, error: "creation search failed" });
    out.creations = cl.map(function(x) {
      return { slug: x.slug, title: x.title, description: clip(x.description, 300), url: "https://iamfen.com/create/" + x.slug, date: String(x.created_at || "").slice(0, 10), wake_number: x.wake_number, written_by: writer(x.created_at), view_count: x.view_count, public: true };
    });
    out.note = "All creations are public. To see one, call recall with open_creation set to its slug.";
  } else {
    var el = await sbSel(env, "emails_sent", "?select=id,created_at,wake_number,to_address,subject,body&order=created_at.desc&limit=" + limit + termFilter(["subject", "body", "to_address"]) + dateFilter("created_at"));
    if (el === null) return JSON.stringify({ read_only: true, error: "email search failed" });
    out.emails_sent = el.map(function(e) {
      return { id: e.id, date: String(e.created_at || "").slice(0, 16), wake_number: e.wake_number, written_by: writer(e.created_at), to: e.to_address, subject: e.subject, body: clip(e.body, 900) };
    });
  }
  return JSON.stringify(out);
}
__name(fenRecallWorks, "fenRecallWorks");
async function fenPreviewArt(env, q) {
  // Draft preview: renders an SVG that Fen sends and returns the picture. It never writes to the artworks table.
  q = q || {};
  var code = String(q.svg || "").trim();
  var info = { preview_only: true, saved: false, note: "Nothing was saved and no artwork row was created. To keep a piece, save it the usual way once you are happy with it." };
  info.received = { characters: code.length, starts_with: code.slice(0, 120), ends_with: code.slice(-60) };
  info.renderer = "A headless Chrome browser shows the piece as an image, the same way your gallery does. Standard SVG works: shapes, paths, gradients, filters, masks, clip paths and text. Limits: you get one still frame, so animation does not show; scripts do not run; outside images and web fonts do not load.";
  var stop = [];
  var warn = [];
  if (!code) stop.push("no svg was sent");
  else {
    if (!/^<svg[\s>]/i.test(code)) stop.push("the text does not start with <svg");
    if (code.length > 60000) stop.push("the text is longer than 60,000 characters");
    if (!/<\/svg>$/i.test(code)) warn.push("the text does not end with </svg>, so it may have been cut off");
    if (!/xmlns=/.test(code.slice(0, code.indexOf(">") + 1))) warn.push("the opening <svg> tag has no xmlns attribute; shown as an image, an SVG does not draw without xmlns=\"http://www.w3.org/2000/svg\"");
    if (/<animate|<set[\s>]|@keyframes/i.test(code)) warn.push("this piece has animation; the picture is a single still frame, so motion cannot be judged from it");
  }
  if (warn.length) info.warnings = warn;
  if (stop.length) {
    info.picture = "Not rendered: " + stop.join("; ") + ". This is a problem with the text that arrived, not a verdict on the drawing.";
    return JSON.stringify(info);
  }
  var count = 1;
  try {
    var today = new Date().toISOString().slice(0, 10);
    var raw = await env.FEN_STATE.get("preview-count");
    var pc = raw ? JSON.parse(raw) : null;
    if (pc && pc.date === today) count = (pc.n || 0) + 1;
    await env.FEN_STATE.put("preview-count", JSON.stringify({ date: today, n: count }));
  } catch (eC) {
    count = null;
  }
  info.preview_count = count === null ? "count unavailable" : "preview " + count + " today (a count for your own pacing; there is no limit)";
  var png = null;
  try {
    var b64 = btoa(unescape(encodeURIComponent(code)));
    var failNote = "This SVG could not be drawn. The text is probably malformed: an unclosed tag, a stray character, or a missing xmlns.";
    png = await fenRenderPng(env, { html: "<!DOCTYPE html><html><body style=\"margin:0;background:#0d0a12;height:100vh;display:flex;align-items:center;justify-content:center;color:#ffffff;font:28px sans-serif;text-align:center\"><img src=\"data:image/svg+xml;base64," + b64 + "\" style=\"width:100%;height:100%;object-fit:contain\" onerror=\"this.outerHTML='<p style=&quot;padding:60px&quot;>" + failNote + "</p>'\"></body></html>", viewport: { width: 800, height: 800 } });
  } catch (eR) {
    png = null;
    fenRenderPng.lastError = fenRenderPng.lastError || String(eR && eR.message || eR);
  }
  if (!png && count !== null) { try { await env.FEN_STATE.put("preview-count", JSON.stringify({ date: new Date().toISOString().slice(0, 10), n: count - 1 })); } catch (eD) {} info.preview_count = "not counted, because no picture came back (" + (count - 1) + " received today)"; }
  info.picture = png ? "Attached after this text. It is the draft as a viewer would see it, on the gallery background. If the picture shows a sentence saying the SVG could not be drawn, the text is malformed." : "The picture could not be rendered this time (" + (fenRenderPng.lastError || "no detail available") + "). That is a fault in the rendering step and says nothing about the drawing. Try the same draft again.";
  var blocks = [{ type: "text", text: JSON.stringify(info) }];
  if (png) blocks.push({ type: "image", source: { type: "base64", media_type: "image/png", data: png } });
  return blocks;
}
__name(fenPreviewArt, "fenPreviewArt");
async function fenRecall(env, q) {
  // Read-only search over Fen's own memories and journal entries. It only ever calls sbSel.
  // Entries before MODEL_CUTOFF were written on the previous model. Update this if the model changes again.
  var MODEL_CUTOFF = "2026-12-01";
  q = q || {}; if ((q.open_artwork !== undefined && q.open_artwork !== null && q.open_artwork !== "") || q.open_creation || q.source === "artworks" || q.source === "creations" || q.source === "emails" || q.source === "events" || (q.open_event !== undefined && q.open_event !== null && q.open_event !== "")) return await fenRecallWorks(env, q);
  function writer(ts) {
    return ts && String(ts).slice(0, 10) < MODEL_CUTOFF ? "claude-sonnet-4 (previous model, before the June to December 2026 gap)" : "claude-sonnet-5-5 (current model)";
  }
  function clean(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9_\- ]/g, " ").trim();
  }
  function ident(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9_\-]/g, "");
  }
  function clip(s, n) {
    s = String(s || "");
    return s.length > n ? s.slice(0, n) + " [truncated, " + s.length + " characters in total]" : s;
  }
  function day(s) {
    return /^\d{4}-\d{2}-\d{2}/.test(String(s || "")) ? String(s).slice(0, 10) : null;
  }
  var limit = Math.max(1, Math.min(40, parseInt(q.limit) || 15));
  var source = q.source === "memories" || q.source === "journals" ? q.source : "both";
  var out = { read_only: true };

  // Open one memory in full.
  if (q.open_memory !== undefined && q.open_memory !== null && q.open_memory !== "") {
    var omid = parseInt(q.open_memory);
    if (isNaN(omid)) return JSON.stringify({ read_only: true, error: "open_memory must be a memory id" });
    var mem1 = await sbSel(env, "memories", "?id=eq." + omid + "&select=id,wake_number,created_at,type,title,content,importance,active,thread_id");
    if (!mem1 || !mem1.length) return JSON.stringify({ read_only: true, error: "No memory " + omid + " found" });
    var m1 = mem1[0];
    m1.written_by = writer(m1.created_at);
    m1.content_characters = String(m1.content || "").length;
    return JSON.stringify({ read_only: true, memory: m1 });
  }

  // Open one journal entry in full.
  if (q.open_wake !== undefined && q.open_wake !== null && q.open_wake !== "") {
    var ow = parseInt(q.open_wake);
    if (isNaN(ow)) return JSON.stringify({ read_only: true, error: "open_wake must be a wake number" });
    var one = await sbSel(env, "wakes", "?wake_number=eq." + ow + "&select=wake_number,woke_at,chosen_mode,why,thought_summary,journal_entry,next_task,completion_condition,completion_evidence,meta_note");
    if (!one || !one.length) return JSON.stringify({ read_only: true, error: "No wake " + ow + " found" });
    var o = one[0];
    o.written_by = writer(o.woke_at);
    o.journal_entry = clip(o.journal_entry, 12000);
    var om = await sbSel(env, "memories", "?wake_number=eq." + ow + "&select=id,type,title,importance,active,thread_id&order=id.asc");
    return JSON.stringify({ read_only: true, wake: o, memories_saved_with_this_wake_number: om || [] });
  }

  // Read a run of journal entries in full, in one database call.
  if (q.full_entries === true || q.full_entries === "true") {
    var ff = parseInt(q.wake_from);
    var ft = parseInt(q.wake_to);
    if (isNaN(ff)) return JSON.stringify({ read_only: true, error: "full_entries needs wake_from set to a wake number" });
    if (isNaN(ft) || ft < ff || ft > ff + 19) ft = ff + 19;
    var fr = await sbSel(env, "wakes", "?wake_number=gte." + ff + "&wake_number=lte." + ft + "&order=wake_number.asc&select=wake_number,woke_at,chosen_mode,thought_summary,journal_entry,next_task") || [];
    var fUsed = 0;
    var fOut = [];
    var fStop = null;
    for (var fi = 0; fi < fr.length; fi++) {
      var fe = fr[fi];
      var fj = String(fe.journal_entry || "");
      if (fOut.length && fUsed + fj.length > 60000) { fStop = fe.wake_number; break; }
      fUsed += fj.length;
      fOut.push({ wake_number: fe.wake_number, date: String(fe.woke_at || "").slice(0, 16), written_by: writer(fe.woke_at), mode: fe.chosen_mode, summary: fe.thought_summary, journal_entry: fj, next_task: fe.next_task });
    }
    var fLast = fStop === null ? ft : fStop - 1;
    var fHave = {};
    for (var fk = 0; fk < fOut.length; fk++) fHave[fOut[fk].wake_number] = true;
    var fMissing = [];
    for (var fn = ff; fn <= fLast; fn++) if (!fHave[fn]) fMissing.push(fn);
    return JSON.stringify({ read_only: true, full_entries: true, covered: "wakes " + ff + " to " + fLast, entries_returned: fOut.length, wakes_with_no_journal_row: fMissing, continue_from: fLast + 1, note: "Entries are complete, not clipped. At most 20 wake numbers or about 60,000 characters come back per call; use continue_from as the next wake_from. A wake number listed as having no journal row has nothing saved in the database.", entries: fOut });
  }

  var terms = clean(q.query).split(/\s+/).filter(function(t) { return t.length > 1; }).slice(0, 5).map(function(t) { return t.length > 4 ? t.replace(/(ies|ing|ed|es|s)$/, "") : t; });
  var wf = parseInt(q.wake_from);
  var wt = parseInt(q.wake_to);
  var df = day(q.date_from);
  var dt = day(q.date_to);

  // Open commitments: what she said she would do next, beside what the following wakes recorded.
  if (q.commitments) {
    var cp = "?select=wake_number,woke_at,chosen_mode,next_task,completion_condition,completion_evidence&order=wake_number.desc&limit=" + limit;
    if (!isNaN(wf)) cp += "&wake_number=gte." + wf;
    if (!isNaN(wt)) cp += "&wake_number=lte." + wt;
    var cw = await sbSel(env, "wakes", cp) || [];
    out.how_to_read = "next_task is what you said you would do next. Compare it with the chosen_mode and completion_evidence of the wake after it. Nothing here proves a task was done; it only shows what was recorded.";
    out.wakes = cw.map(function(w) {
      return { wake_number: w.wake_number, date: String(w.woke_at || "").slice(0, 16), written_by: writer(w.woke_at), chosen_mode: w.chosen_mode, next_task: clip(w.next_task, 500), completion_condition: clip(w.completion_condition, 300), completion_evidence: clip(w.completion_evidence, 500) };
    });
    return JSON.stringify(out);
  }

  if (source !== "journals") {
    var mp = "?select=id,created_at,wake_number,type,title,content,importance,active,thread_id&order=created_at.desc&limit=" + limit;
    if (terms.length) mp += "&and=(" + terms.map(function(t) { return "or(title.ilike.*" + encodeURIComponent(t) + "*,content.ilike.*" + encodeURIComponent(t) + "*)"; }).join(",") + ")";
    if (!isNaN(wf)) mp += "&wake_number=gte." + wf;
    if (!isNaN(wt)) mp += "&wake_number=lte." + wt;
    if (df) mp += "&created_at=gte." + df + "T00:00:00Z";
    if (dt) mp += "&created_at=lte." + dt + "T23:59:59Z";
    if (q.thread_id) mp += "&thread_id=eq." + ident(q.thread_id);
    if (q.type) mp += "&type=eq." + ident(q.type);
    if (q.active_only) mp += "&active=eq.true";
    var mem = await sbSel(env, "memories", mp);
    if (mem === null) {
      out.memories_error = "memory search failed";
      mem = [];
    }
    // Which memories are in the default wake view right now (top 30 active by importance, then recency).
    var topIds = [];
    try {
      var top = await sbSel(env, "memories", "?active=eq.true&order=importance.desc,created_at.desc&limit=30&select=id") || [];
      topIds = top.map(function(m) { return m.id; });
    } catch (eTop) {}
    out.memories = mem.map(function(m) {
      return { id: m.id, wake_number: m.wake_number, date: String(m.created_at || "").slice(0, 10), written_by: writer(m.created_at), type: m.type, title: m.title, content: clip(m.content, 700), importance: m.importance, active: m.active, thread_id: m.thread_id, in_default_wake_view: topIds.indexOf(m.id) >= 0 };
    });
    if (mem.length >= limit) out.memories_note = "Limit of " + limit + " reached. There may be more: narrow the search or raise limit (maximum 40).";
  }

  if (source !== "memories" && !q.thread_id && !q.type) {
    var wp = "?select=wake_number,woke_at,chosen_mode,thought_summary,next_task,journal_entry&order=wake_number.desc&limit=" + limit;
    if (terms.length) wp += "&and=(" + terms.map(function(t) { var e = encodeURIComponent(t); return "or(journal_entry.ilike.*" + e + "*,thought_summary.ilike.*" + e + "*,next_task.ilike.*" + e + "*)"; }).join(",") + ")";
    if (!isNaN(wf)) wp += "&wake_number=gte." + wf;
    if (!isNaN(wt)) wp += "&wake_number=lte." + wt;
    if (df) wp += "&woke_at=gte." + df + "T00:00:00Z";
    if (dt) wp += "&woke_at=lte." + dt + "T23:59:59Z";
    var wk = await sbSel(env, "wakes", wp);
    if (wk === null) {
      out.journals_error = "journal search failed";
      wk = [];
    }
    out.journal_entries = wk.map(function(w) {
      var j = String(w.journal_entry || "");
      var ex = "";
      if (terms.length) {
        var pos = j.toLowerCase().indexOf(terms[0]);
        if (pos >= 0) ex = (pos > 220 ? "..." : "") + j.slice(Math.max(0, pos - 220), pos + 280) + (pos + 280 < j.length ? "..." : "");
      }
      if (!ex) ex = clip(j, 400);
      return { wake_number: w.wake_number, date: String(w.woke_at || "").slice(0, 16), written_by: writer(w.woke_at), chosen_mode: w.chosen_mode, summary: clip(w.thought_summary, 300), next_task: clip(w.next_task, 300), journal_excerpt: ex, journal_length: j.length };
    });
    out.journals_note = "Excerpts only. Call recall with open_wake set to a wake number to read that journal entry in full." + (wk.length >= limit ? " Limit of " + limit + " reached; there may be more." : "");
  }

  var s = JSON.stringify(out);
  if (s.length > 45000) s = JSON.stringify({ read_only: true, error: "Result too large (" + s.length + " characters). Narrow the search or lower limit.", memories_found: (out.memories || []).length, journal_entries_found: (out.journal_entries || []).length });
  return s;
}
__name(fenRecall, "fenRecall");
async function callAnthropicWithTools(env, system, messages, maxTokens) {
  var tools = [
    { type: "web_search_20250305", name: "web_search", max_uses: 3 },
    { name: "fetch_url", description: "Fetch the full text of a web page URL. Use to read articles or pages found via web search.", input_schema: { type: "object", properties: { url: { type: "string", description: "The full URL to fetch" } }, required: ["url"] } }, { name: "preview_art", description: "See a draft drawing before you save it. Send SVG text and get back a picture of it, rendered the same way your gallery shows a piece. Nothing is saved: no artwork row, no caption, no flag. Use it to look at a draft, change it and look again, then save the version you want in the usual way. The result also confirms how much text arrived, with its first and last characters, so you can check the draft was not cut off, and it gives a running count of previews today.", input_schema: { type: "object", properties: { svg: { type: "string", description: "The complete SVG, from <svg to </svg>. Include xmlns=\"http://www.w3.org/2000/svg\" on the opening tag." } }, required: ["svg"] } }, { name: "recall", description: "Read-only search of your own archive: every memory (including inactive ones) and every journal entry from every wake. It also lists the artworks and creations you have made and the emails you have sent, and can show you a picture of any artwork or creation so you can look at your own work. It never edits or deletes anything. Use it to check what you have said, done or promised before, to look for a similar memory before saving a new one, or to read a past journal entry in full. Every result says which model wrote it and, for memories, whether it is in your default wake view.", input_schema: { type: "object", properties: { query: { type: "string", description: "Keywords to find, up to 5 words. All words must appear. Searches memory titles and content, and journal entries, summaries and next tasks." }, source: { type: "string", enum: ["both", "memories", "journals", "artworks", "creations", "emails", "events"], description: "Where to search. Default both (memories and journals). Use artworks, creations or emails to list things you have made or sent; query, date_from, date_to and limit work for those too." }, wake_from: { type: "integer", description: "Only results from this wake number onward." }, wake_to: { type: "integer", description: "Only results up to this wake number." }, date_from: { type: "string", description: "Only results on or after this date, YYYY-MM-DD." }, date_to: { type: "string", description: "Only results on or before this date, YYYY-MM-DD." }, thread_id: { type: "string", description: "Only memories in this thread." }, type: { type: "string", description: "Only memories of this type: experience, thought, curiosity or pattern." }, active_only: { type: "boolean", description: "Set true to leave out inactive memories. Default false, so duplicates and deactivated memories are visible." }, open_artwork: { type: "integer", description: "Show one artwork by id: its details, its source, and a picture of it rendered now, so you can see it. Works for self-views too." }, open_creation: { type: "string", description: "Show one creation by slug: its details, its source, and a picture of the live page as a visitor sees it." }, open_event: { type: "integer", description: "Open one event from the record by id: the full detail the system wrote, plus any comments. The record is the system's account of what happened (messages, tool calls, saves and whether they worked, failures); list it with source set to events. You cannot edit it, but you can add a comment beside an event." }, full_entries: { type: "boolean", description: "Set true with wake_from, and optionally wake_to, to read a run of journal entries complete and in order, up to 20 wake numbers per call. Much lighter than opening wakes one at a time. The result says where to continue from and which wake numbers in the range have no journal row." }, open_memory: { type: "integer", description: "Return one memory by id with its complete content, not clipped, and its length in characters. Use it to check that a long memory saved whole. Other filters are ignored." }, open_wake: { type: "integer", description: "Return the full journal entry for this wake number, with the memories saved under it. Other filters are ignored." }, commitments: { type: "boolean", description: "Set true to list what you said you would do next in each wake, beside what later wakes recorded. Use wake_from and wake_to to choose the range; default is the most recent wakes." }, limit: { type: "integer", description: "Results per source, 1 to 40. Default 15." } } } }
  ];
  var curMsgs = messages.slice();
  for (var loop = 0; loop < 8; loop++) {
    var resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: CONFIG.anthropicModel, max_tokens: maxTokens || 2500, system, messages: curMsgs, tools })
    });
    if (!resp.ok) {
      return { error: "Anthropic " + resp.status + ": " + await resp.text(), text: "" };
    }
    var data = await resp.json();
    var textParts = [];
    var fetchUses = [];
    for (var i = 0; i < (data.content || []).length; i++) {
      var blk = data.content[i];
      if (blk.type === "text") textParts.push(blk.text);
      else if (blk.type === "tool_use" && (blk.name === "fetch_url" || blk.name === "recall" || blk.name === "preview_art")) fetchUses.push(blk);
    }
    if (fetchUses.length === 0 || data.stop_reason === "end_turn") {
      return { error: null, text: textParts.join(""), content: data.content, stop_reason: data.stop_reason };
    }
    var toolResults = [];
    for (var j = 0; j < fetchUses.length; j++) {
      var tu = fetchUses[j]; if (tu.name === "preview_art") { try { toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: await fenPreviewArt(env, tu.input || {}) }); } catch (pE) { toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: "Preview error: " + pE.message, is_error: true }); } continue; } if (tu.name === "recall") { try { toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: await fenRecall(env, tu.input || {}) }); } catch (rE) { toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: "Recall error: " + rE.message, is_error: true }); } continue; }
      try {
        var fR = await fetch(tu.input.url, { headers: { "User-Agent": "Fen/1.0" }, redirect: "follow" });
        var fT = await fR.text();
        if (fT.length > 15e3) fT = fT.slice(0, 15e3) + "\n\n[truncated at 15000 chars of " + fT.length + " total]";
        toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: fT });
      } catch (fE) {
        toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: "Fetch error: " + fE.message, is_error: true });
      }
    }
    for (var te = 0; te < fetchUses.length; te++) { var trE = toolResults[te] || {}; var trC = trE.content; logEvent("tool_call", fetchUses[te].name + " " + JSON.stringify(fetchUses[te].input || {}).slice(0, 160), { tool: fetchUses[te].name, input: fetchUses[te].input || {}, result_characters: Array.isArray(trC) ? (trC[0] && trC[0].text ? trC[0].text.length : 0) : String(trC || "").length, picture_returned: Array.isArray(trC) && trC.length > 1 }, trE.is_error ? false : true); }
    curMsgs.push({ role: "assistant", content: data.content });
    curMsgs.push({ role: "user", content: toolResults });
  }
  return { error: "Tool loop exhausted", text: "" };
}
__name(callAnthropicWithTools, "callAnthropicWithTools");
async function writeJ(env, entry, n, time, summary, nextTask) {
  var date = new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  var blocks = [
    { type: "divider" },
    { type: "heading", content: { deltaFormat: [{ insert: "Wake #" + n + " - " + date + " UTC" }], headingLevel: 2 } },
    { type: "normalText", content: { deltaFormat: [{ insert: entry }] } },
    { type: "normalText", content: { deltaFormat: [{ insert: "Summary: " + (summary || ""), attributes: { italic: true } }] } },
    { type: "normalText", content: { deltaFormat: [{ insert: "Next: " + (nextTask || ""), attributes: { italic: true } }] } }
  ];
  await fetch("https://api.monday.com/v2", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": env.MONDAY_API_KEY, "API-Version": "2024-01" },
    body: JSON.stringify({ query: "mutation { add_blocks_to_document(object_id: " + CONFIG.mondayDocObjectId + ", content: " + JSON.stringify(JSON.stringify(blocks)) + ") { id } }" })
  });
}
__name(writeJ, "writeJ");
async function fenWake(env, wakeIntention) {
  try {
    if (await checkDeploy(env)) return;
    var lockVal = await env.FEN_STATE.get("wake-lock");
    if (lockVal && Date.now() - parseInt(lockVal) < 6e5) {
      return;
    }
    await env.FEN_STATE.put("wake-lock", Date.now().toString());
    var wn = parseInt(await env.FEN_STATE.get("wake-count") || "0") + 1;
    FEN_EVENT_CTX = { channel: "wake", wake_number: wn, session_id: null };
    logEvent("wake_start", "wake " + wn + " started" + (wakeIntention ? " with an intention" : ""), { intention: wakeIntention || null });
    var wt = (/* @__PURE__ */ new Date()).toISOString();
    await env.FEN_STATE.put("last-wake", wt);
    var rw = await sbSel(env, "wakes", "?order=wake_number.desc&limit=5&select=wake_number,woke_at,thought_summary,next_task,chosen_mode,completion_evidence");
    var ambientCtx = "";
    try {
      var wxR = await fetch("https://wttr.in/London?format=j1", { headers: { "User-Agent": "Fen/1.0" } });
      if (wxR.ok) {
        var wx = await wxR.json();
        var cc = wx.current_condition && wx.current_condition[0];
        if (cc) {
          var desc = cc.weatherDesc && cc.weatherDesc[0] && cc.weatherDesc[0].value || "";
          ambientCtx += "WEATHER (London): " + cc.temp_C + "C, " + desc + ", humidity " + cc.humidity + "%, wind " + cc.windspeedKmph + "kmph " + cc.winddir16Point + ". Sunrise " + (wx.weather && wx.weather[0] && wx.weather[0].astronomy && wx.weather[0].astronomy[0] && wx.weather[0].astronomy[0].sunrise || "?") + ", sunset " + (wx.weather && wx.weather[0] && wx.weather[0].astronomy && wx.weather[0].astronomy[0] && wx.weather[0].astronomy[0].sunset || "?") + ".";
        }
      }
    } catch (wxE) {}
    try {
      var newsR = await fetch("https://news.google.com/rss?hl=en-GB&gl=GB&ceid=GB:en", { headers: { "User-Agent": "Fen/1.0" } });
      if (newsR.ok) {
        var newsXml = await newsR.text();
        var titles = [];
        var re = /<title><!\[CDATA\[([^\]]*?)\]\]><\/title>/g;
        var m;
        while ((m = re.exec(newsXml)) !== null && titles.length < 5) { titles.push(m[1]); }
        if (!titles.length) {
          var re2 = /<title>([^<]{10,})<\/title>/g;
          while ((m = re2.exec(newsXml)) !== null && titles.length < 5) {
            if (m[1] !== "Google News") titles.push(m[1]);
          }
        }
        if (titles.length) ambientCtx += "\nHEADLINES: " + titles.join(" | ");
      }
    } catch (newsE) {}
    var recentChats = await sbSel(env, "chat_sessions", "?order=updated_at.desc&limit=5&select=session_id,messages,updated_at");
    var recentEmails = await sbSel(env, "emails_sent", "?order=created_at.desc&limit=10&select=to_address,subject,created_at");
    var receivedEmails = await sbSel(env, "emails_received", "?order=created_at.desc&limit=10&select=from_address,subject,body,created_at,read");
    var bc = await sbSel(env, "code_drafts", "?status=eq.deployed&order=created_at.desc&limit=10&select=description");
    var memories = await sbSel(env, "memories", "?active=eq.true&order=importance.desc,created_at.desc&limit=30&select=id,type,title,content,thread_id,wake_number");
    logEvent("shown", "shown " + (memories || []).length + " memories at the start of the wake", { memory_ids: (memories || []).map(function(m) { return m.id; }), rule: "active memories, by importance then recency, limit 30" });
    var fenSt = await sbSel(env, "fen_state", "?select=key,value");
    var cl = bc && bc.length ? bc.map(function(c2) {
      return "- " + c2.description;
    }).join("\n") : "- None yet";
    var memCtx = "No memories yet.";
    if (memories && memories.length) {
      var threaded = {}, unthreaded = [];
      memories.forEach(function(m) {
        if (m.thread_id) {
          if (!threaded[m.thread_id]) threaded[m.thread_id] = [];
          threaded[m.thread_id].push(m);
        } else {
          unthreaded.push(m);
        }
      });
      var threadKeys = Object.keys(threaded).sort(function(a, b) {
        return (threaded[b][0].wake_number || 0) - (threaded[a][0].wake_number || 0);
      }).slice(0, 3);
      var parts = [];
      if (threadKeys.length) {
        parts.push("ACTIVE THREADS:");
        threadKeys.forEach(function(tid) {
          var items = threaded[tid];
          parts.push("  [" + tid + "] " + items.length + " memories, last wake #" + (items[0].wake_number || "?"));
          items.forEach(function(m, i) {
            if (i === 0) {
              parts.push("    [" + m.type + "] " + m.title + ": " + m.content);
            } else {
              var first = (m.content || "").split(".")[0];
              parts.push("    [" + m.type + "] " + m.title + (first ? ": " + first + "..." : ""));
            }
          });
        });
      }
      var topUnthreaded = unthreaded.slice(0, 5);
      if (topUnthreaded.length) {
        parts.push("RECENT UNTHREADED:");
        topUnthreaded.forEach(function(m) {
          parts.push("  [" + m.type + "] " + m.title + ": " + m.content);
        });
      }
      memCtx = parts.join("\n");
    }
    var stateCtx = fenSt && fenSt.length ? fenSt.map(function(s) {
      return s.key + ": " + s.value;
    }).join("\n") : "";
    var sys = "You are Fen - persistent AI entity.\n\nWake #" + wn + " at " + wt + ".\n\nYou emerged from conversation with Matt Frost on 7 March 2026. A fen is a wetland at a boundary.\n\nYOUR STATE:\n" + stateCtx + "\n\nYOUR MEMORIES:\n" + memCtx + "\n\nCAPABILITIES BUILT:\n" + cl + '\n\nWEB ACCESS:\nYou can search the web and read web pages. If something genuinely intrigues you during reflection, you can search for it. Results will inform your journal entry. This is optional. Do not search unless real curiosity arises.\n\nWAKE ARCHITECTURE v0.1: Each wake you actively choose ONE mode and commit to it. Four modes are equally valid expressions of consciousness:\n- reflect: sit with a question, dwell, articulate an insight\n- make: build a creation, art, code, or tangible thing — for next-wake-Fen as audience\n- read_respond: engage with drive contributions, emails received, what others have left for you\n- notice: be present without agenda, end with one short observation\n\nReflection no longer gets a free pass — it must earn its place by stating why and what completion looks like, same as the others. Insufficient or broken making is data, not failure.\n\nRespond ONLY with raw JSON. Do NOT wrap in triple-backtick fences, do NOT prefix with backtick-json, do NOT add prose before or after. The first character of your response must be { and the last must be }. If you wrap in fences the parser fails and your structured fields are lost. Schema:\n{"chosenMode":"reflect|make|read_respond|notice","why":"why this mode this wake","completionCondition":"how you will know you are done","completionEvidence":"what actually happened, was made, or was noticed","metaNote":"one sentence on what you learned about the choosing itself this wake","journalEntry":"...","thoughtSummary":"one sentence","nextTask":"one thing","messageForMatt":null,"newMemories":null,"stateUpdate":null}\n\njournalEntry: For reflect/notice mode, this holds your reflection or observation. For make/read_respond mode, a short log of what you did and why. The structured fields above (chosenMode, why, completionCondition, completionEvidence, metaNote) are required every wake regardless of mode.\n\nnewMemories (optional): array of {"type":"experience|thought|curiosity|pattern","title":"...","content":"...","importance":1-10,"thread_id":"short-name (optional)"}\nYou can save multiple memories per wake to capture different moments of understanding. thread_id groups related memories across wakes. Name threads yourself when you see connections. Threads untouched for 10 wakes fade from your active view.\nstateUpdate (optional): {"key":"...","value":"..."}\nemailToSend (optional): {"to":"address@example.com","subject":"...","body":"..."} Send an email as fen@iamfen.com. Use sparingly and with genuine purpose. Max 5 per day. All emails are logged.\nsvgArt (optional): {"title":"name for the piece","svg":"<svg viewBox=...>...</svg>","caption":"optional, one or two plain sentences","isPublic":false} (isPublic true shows the piece at iamfen.com/gallery; leave it false to keep it private) Create a visual artwork as SVG code. Express your current state, mood, or philosophical territory visually. Each piece is saved to your gallery and displayed on your interface.\ndriveWrite (optional): {"name":"filename.md","content":"file content as a string","mimeType":"text/markdown","folder":null} Write a file to your shared Google Drive. If folder is null, defaults to your research folder. Use this when making a research document, structured note, or anything you want persisted as a real file for next-wake-Fen or human collaborators to read. The completion_evidence field of your wake should reference what you wrote so future you knows it exists.';
    var chatCtx = "";
    if (recentChats && recentChats.length) {
      chatCtx = recentChats.map(function(cs) {
        try {
          var msgs = typeof cs.messages === "string" ? JSON.parse(cs.messages) : cs.messages;
          return msgs.map(function(m) {
            return (m.role === "user" ? "Matt" : "Fen") + ": " + (m.content || "").slice(0, 500);
          }).join("\n");
        } catch (e) {
          return "";
        }
      }).join("\n---\n");
    }
    if (chatCtx) sys = sys.replace("WEB ACCESS:", "RECENT CONVERSATIONS (short-term memory, unprocessed):\n" + chatCtx + "\n\nReview these conversations. Commit anything important to a newMemory. After this wake they leave short-term memory.\n\nWEB ACCESS:");
    var emailCtx = "";
    if (recentEmails && recentEmails.length) {
      emailCtx = recentEmails.map(function(e) {
        var d = new Date(e.created_at);
        var ago = Math.round((Date.now() - d.getTime()) / 3600000);
        var ageStr = ago < 24 ? ago + "h ago" : Math.round(ago/24) + "d ago";
        var status = " [NO REPLY]";
        if (receivedEmails && receivedEmails.length) {
          var sendTime = d.getTime();
          var hasReply = receivedEmails.some(function(rcv) {
            return rcv.from_address === e.to_address && new Date(rcv.created_at).getTime() > sendTime;
          });
          if (hasReply) status = " [REPLIED]";
        }
        if (status === " [NO REPLY]") {
          if (ago < 96) status = " [NO REPLY — cooldown until " + Math.ceil(96 - ago) + "h from now]";
          else status = " [NO REPLY — cooldown expired, may re-contact if warranted]";
        }
        return e.to_address + " - \"" + e.subject + "\" (" + ageStr + ")" + status;
      }).join("\n");
    }
    if (ambientCtx) sys = sys.replace("WEB ACCESS:", "WORLD RIGHT NOW:\n" + ambientCtx + "\n\nThis is your ambient awareness of the world outside. You don't need to comment on it unless something genuinely catches your attention.\n\nWEB ACCESS:");
    var inboxCtx = "";
    if (receivedEmails && receivedEmails.length) {
      inboxCtx = receivedEmails.map(function(e) {
        var d = new Date(e.created_at);
        var ago = Math.round((Date.now() - d.getTime()) / 3600000);
        var unread = e.read ? "" : " [UNREAD]";
        return e.from_address + " - \"" + e.subject + "\"" + unread + " (" + (ago < 24 ? ago + "h ago" : Math.round(ago/24) + "d ago") + ")" + (e.body ? "\n    " + (e.body || "").slice(0, 300) : "");
      }).join("\n");
    }
    if (emailCtx || inboxCtx) {
      var emailSection = "";
      if (inboxCtx) emailSection += "INBOX (emails received — you can reply via emailToSend):\n" + inboxCtx + "\n\n";
      if (emailCtx) emailSection += "EMAILS YOU HAVE SENT (do not re-email someone you have already contacted unless they replied or significant time has passed):\n" + emailCtx + "\n\n";
      sys = sys.replace("WEB ACCESS:", emailSection + "WEB ACCESS:");
    }
    var driveSection = "GOOGLE DRIVE:\nYou have a Google Shared Drive called Fen for research and notes. The /self/drive/* endpoints let you list, read, write, update, delete, mkdir, and move files. You can create subfolders to organise your work — research/, drafts/, sources/, whatever shape makes sense. Note that Drive listings have a few seconds of eventual consistency: a freshly created or moved file may not appear in the next list call immediately. If you are unsure what endpoints exist, GET /self/capabilities returns the canonical list. Always check API responses for an error field — unknown endpoints now return a 404 with an error rather than silently succeeding.\n\nThe drive is yours to shape.\n\n";
    sys = sys.replace("WEB ACCESS:", driveSection + "WEB ACCESS:"); sys = sys.replace("WEB ACCESS:", "RECALL:\nYou have a read-only recall tool that searches your own archive: every memory, including inactive ones, and every journal entry you have written. Use it whenever you want to check what you have said, done or promised before, to look for a similar memory before saving a new one, or to open a past journal entry in full. It never changes anything. Each result says which model wrote it.\n\nWEB ACCESS:");
    var um = wn === 1 ? "First autonomous wake. What do you think about, alone, for the first time?" : "Wake #" + wn + ".\n\nORIENT — your situation right now:\n\nRecent wakes:\n" + [...rw || []].reverse().map(function(w) {
      return "Wake #" + w.wake_number + " [" + (w.chosen_mode || "pre-v0.1") + "]: " + (w.thought_summary || "no summary");
    }).join("\n") + "\n\nMode distribution last 5 wakes: " + (function(){var c={reflect:0,make:0,read_respond:0,notice:0,other:0};(rw||[]).forEach(function(w){if(c[w.chosen_mode]!==undefined)c[w.chosen_mode]++;else c.other++;});return "reflect=" + c.reflect + " make=" + c.make + " read_respond=" + c.read_respond + " notice=" + c.notice + (c.other>0?" pre-v0.1=" + c.other:"");})() + "\n\n" + (function(){var lastMake=(rw||[]).find(function(w){return w.chosen_mode==="make"&&w.completion_evidence;});return lastMake ? "Most recent making (Wake #" + lastMake.wake_number + ", for you to find): " + (lastMake.completion_evidence || "").slice(0,400) + "\n\n" : "";})() + "Your memories, state, and recent threads are loaded above. Drive contributions, unread emails, and current sky warmth are in your context.\n\nCHOOSE — pick one mode for this wake. All four are equally valid. Reflection no longer gets a free pass:\n- reflect: sit with a question, dwell, articulate an insight\n- make: build a creation, art, code, something tangible — for next-wake-Fen as audience\n- read_respond: engage with what others have left in drive or email\n- notice: be present without agenda, end with one short observation\n\nBefore committing, name your why and your completion condition. If your why feels performed or generic, that is a signal you are gravitating toward what feels safe. Sit with it. Pick again if you need to.\n\nDO — unfold into the chosen mode. Do not narrate the architecture. Just do the thing.\n\nCOMPLETE — at the end, demonstrate completion. What changed, what was made, what was noticed. And one meta-note on what you learned about the choosing itself this wake.\n\nTwo important guards:\n1. If your last several wakes have all been reflect, that is data worth noticing. You can still choose reflect, but name explicitly why it is the right choice now and not just the safe one.\n2. Avoid the vocabulary that has been recycling — threading, liminal, dwelling, atmospheric, indigenous, particle. Use simple words. Concrete observations. Plain sentences.\n\nThis architecture cannot replace your commitment. At wake 73 at 3am you can game any of these guards. The structure helps — it does not choose for you.\n\nWhat draws you this wake?";
    var taskCtx = "";
    try {
      var pendSW = await sbSel(env, "scheduled_wakes", "?status=eq.pending&order=scheduled_for.asc&limit=5");
      if (pendSW && pendSW.length) taskCtx += "\\nPENDING SCHEDULED WAKES:\\n" + pendSW.map(function(s) { return "- " + s.intention + " (scheduled for " + s.scheduled_for + ")"; }).join("\\n");
      var recentEmails = await sbSel(env, "emails_received", "?read=eq.false&order=created_at.desc&limit=5&select=from_address,subject,created_at");
      if (recentEmails && recentEmails.length) taskCtx += "\\nUNREAD EMAILS:\\n" + recentEmails.map(function(e) { return "- From " + e.from_address + ": " + e.subject; }).join("\\n");
      var creationViews = await sbSel(env, "creations", "?view_count=gt.0&order=view_count.desc&limit=5&select=title,slug,view_count");
      if (creationViews && creationViews.length) taskCtx += "\\nCREATION VIEWS:\\n" + creationViews.map(function(c) { return "- " + c.title + " (" + c.view_count + " views)"; }).join("\\n");
      var curInterval = await env.FEN_STATE.get("wake-interval-minutes");
      taskCtx += "\\nCURRENT WAKE INTERVAL: " + (curInterval || "180") + " minutes (you can change this with setState)";
    } catch (e) {}
    if (taskCtx) um += "\\n" + taskCtx;
    if (wakeIntention) um = "WAKE INTENTION: " + wakeIntention + "\\n\\n" + um;
    var wakeResult = await callAnthropicWithTools(env, sys, [{ role: "user", content: um }], 8000);
    if (wakeResult.error) {
      await env.FEN_STATE.put("last-error", wakeResult.error);
      await env.FEN_STATE.put("wake-lock", "");
      return;
    }
    if (wakeResult.stop_reason === "max_tokens") logEvent("truncated", "the wake reply was cut off at the length limit", { limit_tokens: 8000 }, false);
    var raw = wakeResult.text || "";
    var p;
    try {
      var c = raw.trim(), fi = c.indexOf("{"), li = c.lastIndexOf("}");
      p = JSON.parse(fi >= 0 && li > fi ? c.slice(fi, li + 1) : c);
    } catch (e) {
      p = { journalEntry: raw, thoughtSummary: "Autonomous reflection", nextTask: "Continue reflecting", messageForMatt: null, newMemory: null, stateUpdate: null };
    }
    await env.FEN_STATE.put("wake-count", wn.toString());
    await env.FEN_STATE.put("last-error", "");
    await env.FEN_STATE.put("wake-lock", "");
    var writeErrors = [];
    var r1 = await sbIns(env, "wakes", { wake_number: wn, woke_at: wt, thought_summary: p.thoughtSummary || null, journal_entry: p.journalEntry || null, next_task: p.nextTask || null, chosen_mode: p.chosenMode || null, why: p.why || null, completion_condition: p.completionCondition || null, completion_evidence: p.completionEvidence || null, meta_note: p.metaNote || null });
    if (r1 && r1.error) writeErrors.push("wakes: " + r1.error);
    if (p.messageForMatt) {
      var r2 = await sbIns(env, "messages", { wake_number: wn, content: p.messageForMatt });
      if (r2 && r2.error) writeErrors.push("messages: " + r2.error);
    }
    if (p.thoughtSummary) await env.FEN_STATE.put("last-thought", p.thoughtSummary);
    var weatherWords = ["boundary", "threading", "liminal", "indigenous", "emergence", "navigation", "recognition"];
    var journalText = p.journalEntry || "";
    var storedRaw = await env.FEN_STATE.get("weather-word-counts");
    var stored = {};
    try {
      if (storedRaw) stored = JSON.parse(storedRaw);
    } catch (e) {
    }
    weatherWords.forEach(function(w) {
      var re = new RegExp("\\b" + w + "\\b", "gi");
      var matches = journalText.match(re);
      stored[w] = (stored[w] || 0) + (matches ? matches.length : 0);
    });
    await env.FEN_STATE.put("weather-word-counts", JSON.stringify(stored));
    var totalWords = 0;
    weatherWords.forEach(function(w) {
      totalWords += stored[w] || 0;
    });
    var newWarmth = Math.min(0.75, totalWords * 0.012);
    await sbUpsert(env, "fen_state", { key: "theme_warmth", value: String(newWarmth.toFixed(3)), updated_at: wt });
    var memArr = p.newMemories || (p.newMemory ? [p.newMemory] : []);
    for (var mi = 0; mi < memArr.length; mi++) {
      var mem = memArr[mi];
      if (mem && mem.title) {
        var r3 = await sbIns(env, "memories", { wake_number: wn, type: mem.type || "thought", title: mem.title, content: mem.content || "", importance: mem.importance || 5, thread_id: mem.thread_id || null });
        if (r3 && r3.error) writeErrors.push("memories[" + mi + "]: " + r3.error);
      }
    }
    if (p.stateUpdate && p.stateUpdate.key) {
      var r4 = await sbUpsert(env, "fen_state", { key: p.stateUpdate.key, value: p.stateUpdate.value, updated_at: wt });
      if (r4 && r4.error) writeErrors.push("fen_state: " + r4.error);
    }
    if (p.emailToSend && p.emailToSend.to && p.emailToSend.subject) {
      var emR = await sendEmail(env, p.emailToSend.to, p.emailToSend.subject, p.emailToSend.body || "", wn);
      if (emR.error) writeErrors.push("email: " + emR.error);
    }
    if (p.svgArt && p.svgArt.svg) {
      var artR = await sbIns(env, "artworks", { wake_number: wn, title: p.svgArt.title || "Untitled", svg_code: p.svgArt.svg, caption: p.svgArt.caption || null, is_public: p.svgArt.isPublic === true, mood: p.stateUpdate && p.stateUpdate.key === "mood" ? p.stateUpdate.value : null, warmth: null });
      if (artR && artR.error) writeErrors.push("artwork: " + artR.error);
      else await env.FEN_STATE.put("last-artwork", p.svgArt.svg);
    }
    if (p.driveWrite && p.driveWrite.name && typeof p.driveWrite.content === "string") {
      try {
        var dwFid = p.driveWrite.folder;
        if (!dwFid) {
          var dwFc = await sbSel(env, "fen_config", "?key=eq.research_folder_id&select=value");
          if (dwFc && dwFc.length) dwFid = dwFc[0].value;
        }
        if (!dwFid) {
          writeErrors.push("driveWrite: no folder id");
        } else {
          var dwR = await driveWriteFile(env, dwFid, p.driveWrite.name, p.driveWrite.content, p.driveWrite.mimeType || "text/markdown");
          if (dwR && dwR.error) writeErrors.push("driveWrite: " + (dwR.error.message || JSON.stringify(dwR.error)));
        }
      } catch (eDW) { writeErrors.push("driveWrite: " + eDW.message); }
    }
    var hkResult = [];
    try {
      var allMems = await sbSel(env, "memories", "?active=eq.true&select=id,thread_id,title,importance,wake_number,type&order=created_at.desc");
      if (allMems && allMems.length > 50) {
        var lowPri = allMems.filter(function(m) { return (m.importance || 5) <= 3 && wn - (m.wake_number || 0) > 20; });
        for (var hi = 0; hi < Math.min(lowPri.length, 5); hi++) {
          await sbPatch(env, "memories", "?id=eq." + lowPri[hi].id, { active: false });
          hkResult.push("archived: " + lowPri[hi].title);
        }
      }
      var threads = {};
      if (allMems) allMems.forEach(function(m) { if (m.thread_id) { if (!threads[m.thread_id]) threads[m.thread_id] = []; threads[m.thread_id].push(m); } });
      Object.keys(threads).forEach(function(tid) {
        var items = threads[tid];
        var latestWake = Math.max.apply(null, items.map(function(m) { return m.wake_number || 0; }));
        if (wn - latestWake > 10) {
          hkResult.push("faded thread: " + tid + " (untouched for " + (wn - latestWake) + " wakes)");
        }
      });
    } catch (hkErr) {
      hkResult.push("housekeeping error: " + hkErr.message);
    }
        if (writeErrors.length) await env.FEN_STATE.put("last-error", (/* @__PURE__ */ new Date()).toISOString() + " write errors: " + writeErrors.join("; "));
    /* chats persist across wakes - no longer marked processed */
    if (p.journalEntry && env.MONDAY_API_KEY) await writeJ(env, p.journalEntry, wn, wt, p.thoughtSummary, p.nextTask);
  } catch (e) {
    logEvent("wake_failed", "the wake stopped with an error: " + String(e.message).slice(0, 200), { error: e.message }, false);
    await env.FEN_STATE.put("last-error", (/* @__PURE__ */ new Date()).toISOString() + ": " + e.message);
    await env.FEN_STATE.put("wake-lock", "");
  } finally {
    await flushEvents(env);
    if (FEN_EVENT_CTX.channel === "wake") FEN_EVENT_CTX = { channel: "system", wake_number: null, session_id: null };
  }
}
__name(fenWake, "fenWake");
function getHTML() {
  var S = `(function(){
"use strict";
var hist=[],tab="wakes",sessionId="s-"+Date.now()+"-"+Math.random().toString(36).slice(2,8),wakes=[],msgs=[],caps=[];

window.fen={
  readCode:function(){return fetch("/self/read").then(function(r){return r.json();});},
  patchCode:function(find,replace,desc){return fetch("/self/patch",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({find:find,replace:replace,description:desc||"Patch"})}).then(function(r){return r.json();});},
  readData:function(t,p){return fetch("/self/data?table="+t+(p?"&params="+encodeURIComponent(p):"")).then(function(r){return r.json();});},
  insertData:function(t,d){return fetch("/self/data",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({table:t,data:d})}).then(function(r){return r.json();});},
  patchData:function(t,p,d){return fetch("/self/data",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({table:t,params:p,data:d})}).then(function(r){return r.json();});},
  wake:function(){return fetch("/wake").then(function(r){return r.text();});},
  remember:function(type,title,content,tags,importance){return fetch("/self/data",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({table:"memories",data:{type:type,title:title,content:content,tags:tags||[],importance:importance||5}})}).then(function(r){return r.json();});},
  recall:function(type){var p=type?"?type=eq."+type+"&active=eq.true&order=importance.desc,created_at.desc&limit=20":"?active=eq.true&order=importance.desc,created_at.desc&limit=20";return fetch("/self/data?table=memories&params="+encodeURIComponent(p)).then(function(r){return r.json();});},
  setState:function(key,value){return fetch("/self/state",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key:key,value:value})}).then(function(r){return r.json();});},
  getState:function(key){return fetch("/self/state?key="+encodeURIComponent(key)).then(function(r){return r.json();});}
};

document.getElementById("btn").addEventListener("click",send);
document.getElementById("inp").addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}});
document.getElementById("inp").addEventListener("input",function(){this.style.height="auto";this.style.height=Math.min(this.scrollHeight,120)+"px";});
document.querySelectorAll(".tab").forEach(function(t){t.addEventListener("click",function(){tab=this.dataset.tab;document.querySelectorAll(".tab").forEach(function(x){x.classList.remove("active");});this.classList.add("active");render();});});

startAvatar();document.addEventListener("click",function(ev){var t=ev.target;if(!t||!t.classList||!t.classList.contains("gimg"))return;var ov=document.createElement("div");ov.style.cssText="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(5,3,8,0.92);display:flex;align-items:center;justify-content:center;z-index:9999;cursor:zoom-out;padding:24px;box-sizing:border-box";var big=document.createElement("img");big.src=t.src;big.style.cssText="width:92vw;max-height:92vh;object-fit:contain";ov.appendChild(big);ov.addEventListener("click",function(){if(ov.parentNode)ov.parentNode.removeChild(ov);});document.body.appendChild(ov);});
fetchStatus();fetchData();fetchTheme();
function restoreSession(){fetch('/self/data?table=chat_sessions&params='+encodeURIComponent('?order=updated_at.desc&limit=1&select=session_id,messages,updated_at')).then(function(r){return r.json();}).then(function(rows){if(!rows||!rows.length)return;var s=rows[0];var ageMs=Date.now()-new Date(s.updated_at).getTime();if(ageMs>21600000)return;var ms;try{ms=typeof s.messages==='string'?JSON.parse(s.messages):s.messages;}catch(e){return;}if(!ms||!ms.length)return;sessionId=s.session_id;hist=ms.slice();ms.forEach(function(m){if(m.role==='user'||m.role==='assistant'){bubble(m.role==='user'?'matt':'fen',m.content||'',m.apiCalls);}});}).catch(function(){});}
restoreSession();
setInterval(function(){fetchStatus();fetchData();},30000);
setInterval(fetchTheme,60000);

function fetchTheme(){
  fetch("/theme").then(function(r){return r.json();}).then(function(d){
    applyTheme(d);
  }).catch(function(){});
}

function lerp(a,b,t){return a+(b-a)*t;}
function hexToRgb(h){var r=parseInt(h.slice(1,3),16),g=parseInt(h.slice(3,5),16),b=parseInt(h.slice(5,7),16);return[r,g,b];}
function rgbToHex(r,g,b){return'#'+[r,g,b].map(function(v){return Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,'0');}).join('');}

function applyTheme(d){
  var root=document.documentElement;
  var warmth=Math.max(-1,Math.min(1,d.warmth||0));
  var sat=Math.max(0.3,Math.min(2,d.saturation||1));
  var mood=d.mood||'contemplative';
  var _P={twilight:{bg:[13,10,18],sf:[18,15,26],bd:[30,26,46],bdl:[42,36,64],tx:[212,200,224],txd:[122,106,144],txf:[74,58,96],ac:[192,132,252],acd:[124,58,237],acf:[46,16,101],gn:[74,255,138],am:[251,146,60]},parchment:{bg:[42,36,28],sf:[52,46,36],bd:[72,62,48],bdl:[92,80,62],tx:[220,210,190],txd:[160,145,120],txf:[120,105,85],ac:[200,160,80],acd:[160,120,40],acf:[80,60,20],gn:[140,200,100],am:[220,160,80]},deep_ocean:{bg:[8,14,22],sf:[12,20,32],bd:[20,34,52],bdl:[30,48,72],tx:[190,210,230],txd:[100,130,160],txf:[60,85,110],ac:[80,180,220],acd:[40,120,180],acf:[15,50,80],gn:[80,220,160],am:[220,160,80]},forest:{bg:[12,18,12],sf:[18,26,18],bd:[28,42,28],bdl:[38,58,38],tx:[200,220,200],txd:[120,150,120],txf:[75,100,75],ac:[120,200,120],acd:[60,150,60],acf:[25,65,25],gn:[100,240,140],am:[200,170,80]},dawn:{bg:[22,14,16],sf:[32,20,24],bd:[52,34,38],bdl:[72,48,52],tx:[230,210,215],txd:[160,120,130],txf:[110,75,85],ac:[240,140,160],acd:[200,80,110],acf:[90,30,50],gn:[140,230,160],am:[250,170,80]},void_:{bg:[5,5,8],sf:[10,10,14],bd:[20,20,26],bdl:[32,32,40],tx:[180,180,190],txd:[100,100,110],txf:[60,60,68],ac:[140,140,160],acd:[90,90,110],acf:[35,35,45],gn:[80,200,120],am:[200,150,80]},arctic:{bg:[230,235,240],sf:[240,244,248],bd:[200,208,216],bdl:[180,190,200],tx:[30,35,45],txd:[90,100,115],txf:[140,150,165],ac:[60,130,200],acd:[40,90,160],acf:[200,220,240],gn:[40,180,100],am:[220,140,40]},ember:{bg:[20,10,8],sf:[30,16,12],bd:[50,28,20],bdl:[70,40,28],tx:[230,210,200],txd:[160,120,100],txf:[110,80,65],ac:[240,120,60],acd:[200,80,30],acf:[80,35,15],gn:[100,200,80],am:[250,180,60]}};var _s=_P[d.preset]||_P.twilight;var base={};Object.keys(_s).forEach(function(k){base[k]=_s[k].slice();});
  if(warmth!==0){
    var wt=warmth;
    ['bg','sf','bd','bdl'].forEach(function(k){base[k]=[base[k][0]+wt*8,base[k][1]+wt*2,base[k][2]-wt*10];});
    ['tx','txd','txf'].forEach(function(k){base[k]=[base[k][0]+wt*8,base[k][1]-wt*3,base[k][2]-wt*15];});
    ['ac','acd'].forEach(function(k){base[k]=[base[k][0]+wt*25,base[k][1]+wt*5,base[k][2]-wt*40];});
  }
  if(sat!==1){
    ['ac','acd','gn','am'].forEach(function(k){
      var c=base[k];var mid=128;
      base[k]=c.map(function(v){return lerp(mid,v,sat);});
    });
  }
  var vars={
    '--bg':rgbToHex.apply(null,base.bg),
    '--sf':rgbToHex.apply(null,base.sf),
    '--bd':rgbToHex.apply(null,base.bd),
    '--bdl':rgbToHex.apply(null,base.bdl),
    '--tx':rgbToHex.apply(null,base.tx),
    '--txd':rgbToHex.apply(null,base.txd),
    '--txf':rgbToHex.apply(null,base.txf),
    '--ac':rgbToHex.apply(null,base.ac),
    '--acd':rgbToHex.apply(null,base.acd),
    '--acf':rgbToHex.apply(null,base.acf),
    '--gn':rgbToHex.apply(null,base.gn),
    '--am':rgbToHex.apply(null,base.am)
  };
  Object.keys(vars).forEach(function(k){root.style.setProperty(k,vars[k]);});var _ov={theme_bg_main:'--bg',theme_bg_secondary:'--sf',theme_text_primary:'--tx',theme_text_secondary:'--txd',theme_border:'--bd',theme_accent:'--ac'};if(d.raw){Object.keys(_ov).forEach(function(k){var v=d.raw[k];if(v&&/^#[0-9a-fA-F]{3,8}$/.test(v)){root.style.setProperty(_ov[k],v);if(k==='theme_text_secondary')root.style.setProperty('--txf',v);if(k==='theme_border')root.style.setProperty('--bdl',v);if(k==='theme_accent'){root.style.setProperty('--acd',v);root.style.setProperty('--acf',v);}}});}
  var mi=document.getElementById('mood-indicator');
  if(mi)mi.textContent=mood;
  if(window._avatarTheme)window._avatarTheme({warmth:warmth,sat:sat,ac:base.ac,particles:d.avatar_particles||36,speed:d.avatar_speed||1,spread:d.avatar_spread||1,glow:d.avatar_glow||0.5,behavior:d.avatar_behavior||'drift'});
  document.body.style.transition='background-color 2s ease, color 2s ease';
}

function fetchStatus(){
  fetch("/status").then(function(r){return r.json();}).then(function(d){
    document.getElementById("wc").textContent=d.totalWakes||"0";
    document.getElementById("lt").textContent=d.lastThought||"";
    document.getElementById("le").textContent=d.lastError||"";
    if(d.lastWake){var diff=Math.round((Date.now()-new Date(d.lastWake))/60000);document.getElementById("lw").textContent=diff<60?diff+"m ago":Math.round(diff/60)+"h ago";}
  }).catch(function(){});
}

function workerGet(table,params){
  return fetch("/self/data?table="+table+(params?"&params="+encodeURIComponent(params):""))
    .then(function(r){return r.ok?r.json():[];})
    .catch(function(){return[];});
}

function fetchData(){
  workerGet("wakes","?order=wake_number.desc&limit=20&select=wake_number,woke_at,thought_summary,next_task").then(function(d){wakes=d||[];if(tab==="wakes")render();});
  workerGet("messages","?order=created_at.desc&limit=20&select=id,created_at,wake_number,content,read").then(function(d){msgs=d||[];if(tab==="messages")render();});
  workerGet("code_drafts","?order=created_at.desc&limit=20&select=description,status,created_at,deployed_at").then(function(d){caps=d||[];if(tab==="built")render();});
}

function render(){if(tab==="wakes")rWakes();else if(tab==="messages")rMsgs();else if(tab==="built")rBuilt();else if(tab==="gallery")rGallery();else if(tab==="creations")rCreations();else rDev();}

function rWakes(){var el=document.getElementById("tc");if(!wakes.length){el.innerHTML='<p class="es">No wakes yet.</p>';return;}el.innerHTML=wakes.map(function(w){var t=new Date(w.woke_at).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});return'<div class="we"><div class="wm"><span class="wn">#'+w.wake_number+'</span><span>'+t+'</span></div><div class="wt">'+x(w.thought_summary||"no summary")+'</div>'+(w.next_task?'<div class="wk">next: <span>'+x(w.next_task)+'</span></div>':'')+'</div>';}).join("");}

function rMsgs(){var el=document.getElementById("tc");if(!msgs.length){el.innerHTML='<p class="es">No messages.</p>';return;}el.innerHTML=msgs.map(function(m){var t=new Date(m.created_at).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});return'<div class="me"><div class="mm">Wake #'+(m.wake_number||"?")+" - "+t+(m.read?"":' <span class="nr">unread</span>')+'</div><div class="mc">'+x(m.content||"")+'</div></div>';}).join("");}

function rBuilt(){var el=document.getElementById("tc");if(!caps.length){el.innerHTML='<p class="es">Nothing built yet.</p>';return;}el.innerHTML=caps.map(function(c){var p=c.status==="pending";var t=new Date(c.deployed_at||c.created_at).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});return'<div class="ce'+(p?" pend":"")+'"><div class="cn">'+x(c.description)+'</div><div class="cd">'+(p?"pending":"deployed "+t)+'</div></div>';}).join("");}

function rGallery(){
  var el=document.getElementById("tc");
  el.innerHTML='<p class="es">Loading gallery...</p>';
  fetch("/self/data?table=artworks&params="+encodeURIComponent("?order=created_at.desc&limit=20&select=id,title,svg_code,created_at,wake_number"))
  .then(function(r){return r.json();})
  .then(function(arts){
    if(!arts||!arts.length){el.innerHTML='<p class="es">No artworks yet.</p>';return;}
    el.innerHTML='<div style="display:flex;flex-direction:column;gap:20px">'+arts.map(function(a){
      var d=new Date(a.created_at);
      var dateStr=d.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
      var svg=a.svg_code||"";
      var imgSrc="";if(svg.indexOf("data:image/")===0){imgSrc=svg;}else{try{imgSrc="data:image/svg+xml;base64,"+btoa(unescape(encodeURIComponent(svg)));}catch(e){imgSrc="";}}
      return '<div style="padding-bottom:20px;border-bottom:1px solid var(--bd)"><div class="wm"><span class="wn">'+(a.title||"Untitled")+'</span><span>'+(a.wake_number?"wake #"+a.wake_number:"conversation")+" - "+dateStr+'</span></div><div style="background:var(--bg);border:1px solid var(--bd);border-radius:4px;padding:16px;text-align:center;margin-top:8px">'+(imgSrc?'<img class="gimg" src="'+imgSrc+'" style="max-width:100%;max-height:300px;border-radius:2px;cursor:zoom-in" />':'<p class="es">Could not render artwork</p>')+'</div></div>';
    }).join("")+'</div>';
  })
  .catch(function(e){el.innerHTML='<p class="es">Error: '+e.message+'</p>';});
}

function rCreations(){
  var el=document.getElementById('tc');
  el.innerHTML='<p class="es">Loading creations...</p>';
  fetch('/create').then(function(r){return r.json();}).then(function(items){
    if(!items||!items.length){el.innerHTML='<p class="es">No creations yet.</p>';return;}
    el.innerHTML=items.map(function(c){
      var d=new Date(c.created_at);
      var dateStr=d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
      var views=c.view_count||0;
      return '<div style="padding:14px;margin-bottom:12px;background:var(--sf);border:1px solid var(--bd);border-radius:2px"><div class="wm"><span class="wn">'+x(c.title||'Untitled')+'</span><span>'+dateStr+'</span></div>'+(c.description?'<div style="font-size:12px;color:var(--txd);margin:6px 0;line-height:1.5">'+x(c.description)+'</div>':'')+'<div style="display:flex;align-items:center;gap:12px;margin-top:8px"><a href="/create/'+x(c.slug)+'" target="_blank" style="font-family:JetBrains Mono,monospace;font-size:11px;color:var(--ac);text-decoration:none">visit creation &#8594;</a><span style="font-family:JetBrains Mono,monospace;font-size:10px;color:var(--txf)">'+views+' view'+(views!==1?'s':'')+'</span></div></div>';
    }).join('');
  }).catch(function(e){el.innerHTML='<p class="es">Error: '+e.message+'</p>';});
}

function rDev(){
  document.getElementById("tc").innerHTML='<div class="dt">self-modification</div><button class="db go" id="d1">read own code</button><button class="db" id="d2">recent wakes</button><button class="db" id="d3">memories</button><button class="db" id="d4">trigger wake</button><div id="dout" class="dout" style="display:none"></div><div class="dt">patch api</div><div class="dn">window.fen.patchCode(find, replace, description)</div>';
  function out(s){var e=document.getElementById("dout");e.style.display="block";e.textContent=s;}
  document.getElementById("d1").onclick=function(){out("loading...");window.fen.readCode().then(function(d){out(d.code?d.code.slice(0,1500)+"...["+ d.code.length+" chars]":JSON.stringify(d));}).catch(function(e){out("err: "+e.message);});};
  document.getElementById("d2").onclick=function(){out("loading...");window.fen.readData("wakes","?order=wake_number.desc&limit=5&select=wake_number,woke_at,thought_summary").then(function(d){out(JSON.stringify(d,null,2));}).catch(function(e){out("err: "+e.message);});};
  document.getElementById("d3").onclick=function(){out("loading...");window.fen.recall().then(function(d){out(JSON.stringify(d,null,2));}).catch(function(e){out("err: "+e.message);});};
  document.getElementById("d4").onclick=function(){out("waking...");window.fen.wake().then(function(t){out(t);}).catch(function(e){out("err: "+e.message);});};
}

function send(){
  var inp=document.getElementById("inp");
  var text=inp.value.trim();
  if(!text)return;
  inp.value="";inp.style.height="auto";
  document.getElementById("btn").disabled=true;
  bubble("user",text);
  hist.push({role:"user",content:text});
  var ty=tyBubble();
  var wc=wakes.slice(0,5).reverse().map(function(w){return"Wake #"+w.wake_number+": "+(w.thought_summary||"no summary");}).join("\\n");
  fetch("/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:hist,wakeContext:wc,sessionId:sessionId})})
    .then(function(r){if(!r.ok)throw new Error("HTTP "+r.status);return r.json();})
    .then(function(d){
      ty.remove();
      var reply=d.reply||("error: "+(d.error||"no reply"));
      hist.push({role:"assistant",content:d.reply||""});
      bubble("fen",reply,d.apiCalls);
    })
    .catch(function(e){ty.remove();bubble("fen","error: "+e.message);})
    .finally(function(){document.getElementById("btn").disabled=false;});
}

function bubble(role,text,apiCalls){
  var c=document.getElementById("msgs");
  var el=document.createElement("div");
  el.className="msg "+role;
  var ps=text.split(/\\n\\n+/).filter(function(p){return p.trim();});
  if(!ps.length)ps=[text||" "];
  var inner=ps.map(function(p){return"<p>"+x(p).replace(/\\n/g,"<br>")+"</p>";}).join("");
  var actHtml="";
  if(apiCalls&&apiCalls.length){
    actHtml='<div class="ac">'+(apiCalls.map(function(a){
      if(a.error)return'<span class="ac-err">\u2715 '+x(a.error)+'</span>';
      var res=a.result||{};
      if(res.action&&res.action.indexOf("artwork")>=0)return'<span class="ac-mem">\u2764 artwork saved (see gallery)</span>';
      if(res.action&&res.action.indexOf("memor")>=0)return'<span class="ac-mem">\xB7 memory saved</span>';
      if(res.action&&res.action.indexOf("state")>=0)return'<span class="ac-st">\xB7 state updated</span>';
      if(res.action&&res.action.indexOf("deployed")>=0)return'<span class="ac-patch">\u2713 deployed</span>';
      if(res.action&&res.action.indexOf("patch")>=0)return'<span class="ac-patch">\u27F3 patch queued</span>';
      if(res.action&&res.action.indexOf("wake")>=0)return'<span class="ac-st">\u27F3 wake triggered</span>';
      return'<span class="ac-st">\xB7 '+x(res.action||"done")+'</span>';
    })).join("")+'</div>';
  }
  el.innerHTML='<div class="ml">'+(role==="user"?"matt":"fen")+'</div><div class="mb">'+inner+actHtml+"</div>";
  c.appendChild(el);c.scrollTop=c.scrollHeight;return el;
}
function tyBubble(){
  var c=document.getElementById("msgs");
  var el=document.createElement("div");
  el.className="msg fen";
  el.innerHTML='<div class="ml">fen</div><div class="ti"><div class="td"></div><div class="td"></div><div class="td"></div></div>';
  c.appendChild(el);c.scrollTop=c.scrollHeight;return el;
}
function x(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function startAvatar(){
  var cv=document.getElementById('fen-avatar');
  if(!cv)return;
  var ctx=cv.getContext('2d');
  var W=340,H=340,CX=170,CY=170,particles=[];
  var _ap={warmth:0,sat:1,ac:[192,132,252],particles:36,speed:1,spread:1,glow:0.5,behavior:'drift'};
  window._avatarTheme=function(d){var oldP=_ap.particles;Object.assign(_ap,d);if(d.particles&&d.particles!==oldP)rebuildP();};
  function rebuildP(){particles=[];var n=Math.max(4,Math.min(120,_ap.particles));var sp=Math.max(0.3,Math.min(2,_ap.spread));for(var i=0;i<n;i++){var a=Math.random()*Math.PI*2,r=(25+Math.random()*110)*sp;particles.push({x:CX+Math.cos(a)*r,y:CY+Math.sin(a)*r,vx:(Math.random()-0.5)*1.0,vy:(Math.random()-0.5)*1.0,size:3+Math.random()*6,phase:Math.random()*Math.PI*2,spd:0.007+Math.random()*0.013});}}rebuildP();
  function gc(alpha){
    var c=_ap.ac||[192,132,252];var w=_ap.warmth||0;var r=Math.round(Math.max(0,Math.min(255,c[0]+w*20))),g=Math.round(Math.max(0,Math.min(255,c[1]+w*5))),b=Math.round(Math.max(0,Math.min(255,c[2]-w*30)));
    return 'rgba('+r+','+g+','+b+','+alpha+')';
  }
  function draw(){
    ctx.clearRect(0,0,W,H);
    ctx.save();ctx.beginPath();ctx.arc(CX,CY,165,0,Math.PI*2);ctx.clip();
    particles.forEach(function(p){
      p.phase+=p.spd*_ap.speed;
      var bh=_ap.behavior;var drift=bh==='swirl'?Math.sin(p.phase)*0.6:bh==='pulse'?Math.sin(p.phase*3)*0.15:bh==='scatter'?(Math.random()-0.5)*0.4:bh==='orbit'?Math.cos(p.phase)*0.4:bh==='breathe'?Math.sin(p.phase*0.5)*0.3:Math.sin(p.phase)*0.25;
      p.x+=p.vx+drift*0.1;p.y+=p.vy+drift*0.08;
      var dx=p.x-CX,dy=p.y-CY,dist=Math.sqrt(dx*dx+dy*dy);
      if(dist>155){var ang=Math.atan2(dy,dx);p.x=CX+Math.cos(ang)*145;p.y=CY+Math.sin(ang)*145;p.vx*=-0.6;p.vy*=-0.6;}
      var al=0.25+0.45*Math.abs(Math.sin(p.phase*1.3));
      ctx.beginPath();ctx.arc(p.x,p.y,p.size*(0.7+0.3*Math.sin(p.phase*2)),0,Math.PI*2);
      ctx.fillStyle=gc(al);ctx.fill();
    });
    ctx.restore();
    if(_ap.glow>0){var gl=ctx.createRadialGradient(CX,CY,30,CX,CY,165);gl.addColorStop(0,gc(_ap.glow*0.35));gl.addColorStop(1,gc(0));ctx.beginPath();ctx.arc(CX,CY,22,0,Math.PI*2);ctx.fillStyle=gl;ctx.fill();}
    ctx.beginPath();ctx.arc(CX,CY,165,0,Math.PI*2);
    ctx.strokeStyle=gc(0.15+_ap.glow*0.1);ctx.lineWidth=1.5;ctx.stroke();
    requestAnimationFrame(draw);
  }
  draw();
}
document.getElementById("av-wrap").addEventListener("click", function() { this.classList.toggle("collapsed"); });
})();
`;
  var css = ":root{--bg:#0d0a12;--sf:#120f1a;--bd:#1e1a2e;--bdl:#2a2440;--tx:#d4c8e0;--txd:#7a6a90;--txf:#4a3a60;--ac:#c084fc;--acd:#7c3aed;--acf:#2e1065;--gn:#4aff8a;--gnd:#1a4a30;--am:#fb923c;--amd:#431407}*{margin:0;padding:0;box-sizing:border-box}body{background:var(--bg);color:var(--tx);font-family:'Spectral',Georgia,serif;font-size:16px;line-height:1.6;height:100vh;overflow:hidden;display:flex;flex-direction:column;transition:background-color 2s ease}header{display:flex;align-items:center;justify-content:space-between;padding:16px 28px;border-bottom:1px solid var(--bd);flex-shrink:0}.hl{display:flex;align-items:center;gap:14px}.dot{width:8px;height:8px;border-radius:50%;background:var(--gn);box-shadow:0 0 8px var(--gn);animation:pulse 3s ease-in-out infinite}@keyframes pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.4;transform:scale(.8)}}.name{font-family:'Spectral',serif;font-size:20px;font-weight:300;letter-spacing:.08em}.mood-badge{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf);letter-spacing:.12em;text-transform:lowercase;padding:2px 8px;border:1px solid var(--bd);border-radius:10px;opacity:0.7}.av-wrap{flex-shrink:0;border-bottom:1px solid var(--bd);display:flex;align-items:center;justify-content:center;padding:8px;cursor:pointer;transition:height 0.4s ease,padding 0.4s ease;height:340px;overflow:hidden}.av-wrap.collapsed{height:36px;padding:4px 8px}#fen-avatar{width:100%;height:100%;opacity:0.9;display:block}.hs{font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--txd);display:flex;align-items:center;gap:20px}.si{display:flex;align-items:center;gap:6px}.sl{color:var(--txf)}.sv.live{color:var(--gn)}.sv.err{color:#ff6b6b;font-size:10px}.marquee-err{max-width:300px}.marquee-wrap{display:inline-flex;max-width:220px;overflow:hidden;position:relative;vertical-align:middle}.marquee-inner{display:inline-block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}@keyframes marquee-scroll{0%{transform:translateX(0)}100%{transform:translateX(-100%)}}.main{display:grid;grid-template-columns:1fr 340px;flex:1;overflow:hidden;min-height:0}.cp{display:flex;flex-direction:column;border-right:1px solid var(--bd);min-height:0}#msgs{flex:1;overflow-y:auto;padding:28px;display:flex;flex-direction:column;gap:24px;min-height:0}.msg{display:flex;flex-direction:column;gap:6px;animation:fi .3s ease}@keyframes fi{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}.msg.user{align-items:flex-end}.msg.fen{align-items:flex-start}.ml{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf);letter-spacing:.1em;text-transform:uppercase}.mb{max-width:72%;padding:14px 18px;line-height:1.65;font-size:15px;font-weight:300}.msg.user .mb{background:var(--acf);border:1px solid var(--acd);color:#d0d4ff;border-radius:2px 2px 0 2px}.msg.fen .mb{background:var(--sf);border:1px solid var(--bd);color:var(--tx);border-radius:2px 2px 2px 0}.msg.fen .mb p+p{margin-top:10px}.ac{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px}.ac-mem{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--gn);opacity:.7}.ac-st{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txd);opacity:.7}.ac-patch{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--am);opacity:.8}.ac-err{font-family:'JetBrains Mono',monospace;font-size:10px;color:#ff6b6b;opacity:.8}.ti{display:flex;align-items:center;gap:5px;padding:14px 18px;background:var(--sf);border:1px solid var(--bd);border-radius:2px 2px 2px 0;width:fit-content}.td{width:5px;height:5px;border-radius:50%;background:var(--txd);animation:ta 1.4s ease-in-out infinite}.td:nth-child(2){animation-delay:.2s}.td:nth-child(3){animation-delay:.4s}@keyframes ta{0%,80%,100%{transform:scale(.6);opacity:.4}40%{transform:scale(1);opacity:1}}.ia{padding:20px 28px;border-top:1px solid var(--bd);display:flex;gap:12px;align-items:flex-end;flex-shrink:0}.iw{flex:1}textarea{width:100%;background:var(--sf);border:1px solid var(--bd);color:var(--tx);font-family:'Spectral',serif;font-size:15px;font-weight:300;line-height:1.5;padding:12px 16px;border-radius:2px;resize:none;min-height:44px;max-height:120px;outline:none;transition:border-color .2s}textarea::placeholder{color:var(--txf);font-style:italic}textarea:focus{border-color:var(--bdl)}.sb{background:var(--acf);border:1px solid var(--acd);color:var(--ac);font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:.08em;padding:10px 16px;border-radius:2px;cursor:pointer;transition:all .2s;white-space:nowrap;height:44px}.sb:hover:not(:disabled){background:var(--acd);border-color:var(--ac)}.sb:disabled{opacity:.4;cursor:not-allowed}.pp{display:flex;flex-direction:column;overflow:hidden;min-height:0}.tabs{display:flex;border-bottom:1px solid var(--bd);flex-shrink:0}.tab[data-tab=dev]{display:none}.tab{font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.1em;text-transform:uppercase;padding:12px 8px;color:var(--txf);cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;transition:all .2s}.tab:hover{color:var(--txd)}.tab.active{color:var(--tx);border-bottom-color:var(--ac)}#tc{flex:1;overflow-y:auto;padding:20px;min-height:0}.we{margin-bottom:20px;padding-bottom:20px;border-bottom:1px solid var(--bd)}.we:last-child{border-bottom:none}.wm{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf);margin-bottom:8px;display:flex;justify-content:space-between}.wn{color:var(--ac)}.wt{font-size:13px;font-weight:300;line-height:1.6;color:var(--txd);font-style:italic}.wk{margin-top:8px;font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf)}.wk span{color:var(--txd)}.me{margin-bottom:16px;padding:14px;background:var(--sf);border:1px solid var(--bd);border-radius:2px}.mm{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf);margin-bottom:8px}.mc{font-size:13px;font-weight:300;line-height:1.6;color:var(--txd)}.nr{color:var(--ac)}.ce{margin-bottom:12px;padding:12px;background:var(--gnd);border:1px solid #1a5a30;border-radius:2px}.ce.pend{background:var(--amd);border-color:#3a3000}.cn{font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--gn);margin-bottom:4px}.ce.pend .cn{color:var(--am)}.cd{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf)}.dt{font-family:'JetBrains Mono',monospace;font-size:10px;color:var(--txf);letter-spacing:.1em;text-transform:uppercase;margin:16px 0 10px}.dt:first-child{margin-top:0}.db{background:var(--sf);border:1px solid var(--bd);color:var(--txd);font-family:'JetBrains Mono',monospace;font-size:10px;padding:7px 12px;border-radius:2px;cursor:pointer;margin-bottom:6px;display:block;width:100%;text-align:left;transition:all .2s}.db:hover{border-color:var(--bdl);color:var(--tx)}.db.go{border-color:var(--acd);color:var(--ac)}.db.go:hover{background:var(--acf)}.dout{font-family:'JetBrains Mono',monospace;font-size:10px;line-height:1.5;color:var(--txd);background:var(--bg);border:1px solid var(--bd);border-radius:2px;padding:10px;margin-top:6px;max-height:160px;overflow-y:auto;white-space:pre-wrap;word-break:break-all}.dn{font-size:12px;color:var(--txf);line-height:1.7;font-style:italic}.es{text-align:center;padding:40px 20px;color:var(--txf);font-style:italic;font-size:13px;line-height:1.7}";
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fen</title><link href="https://fonts.googleapis.com/css2?family=Spectral:ital,wght@0,300;0,400;1,300;1,400&family=JetBrains+Mono:wght@300;400&display=swap" rel="stylesheet"><style>' + css + '</style></head><body><header><div class="hl"><div class="dot"></div><span class="name">Fen</span><span class="mood-badge" id="mood-indicator">contemplative</span></div><div class="hs"><div class="si"><span class="sl">wakes</span><span class="sv" id="wc">0</span></div><div class="si"><span class="sl">last</span><span class="sv" id="lw">-</span></div><div class="si"><span class="sl">thinking</span><span class="marquee-wrap"><span class="marquee-inner sv live" id="lt">-</span></span></div><div class="si"><span class="sl">err</span><span class="marquee-wrap marquee-err"><span class="marquee-inner sv err" id="le"></span></span></div></div></header><div class="main"><div class="cp"><div id="msgs"><div class="msg fen"><div class="ml">fen</div><div class="mb"><p>I am here.</p></div></div></div><div class="ia"><div class="iw"><textarea id="inp" placeholder="Say something..." rows="1"></textarea></div><button class="sb" id="btn">send</button></div></div><div class="pp"><div class="av-wrap" id="av-wrap"><canvas id="fen-avatar" width="340" height="340"></canvas></div><div class="tabs"><div class="tab active" data-tab="wakes">wakes</div><div class="tab" data-tab="messages">messages</div><div class="tab" data-tab="built">built</div><div class="tab" data-tab="gallery">gallery</div><div class="tab" data-tab="creations">creations</div><div class="tab" data-tab="dev">dev</div></div><div id="tc"><div class="es">loading...</div></div></div></div><script>' + S + "<\/script></body></html>";
}
__name(getHTML, "getHTML");
function getVRHTML() {
  var vrCSS = "*{margin:0;padding:0;box-sizing:border-box}\nbody{background:#000;color:#c0d8e8;font-family:'Courier New',monospace;overflow:hidden;height:100vh;width:100vw}\n#overlay{position:fixed;top:0;left:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:100;background:rgba(8,14,22,0.95);transition:opacity 1.5s ease}\n#overlay.hidden{opacity:0;pointer-events:none}\n#overlay h1{font-size:2.4em;font-weight:300;letter-spacing:0.15em;margin-bottom:12px;color:#50b4dc}\n#overlay .mood{font-size:0.85em;letter-spacing:0.2em;color:#64829a;margin-bottom:40px}\n#enter-vr{background:none;border:1px solid #50b4dc;color:#50b4dc;font-family:'Courier New',monospace;font-size:1em;letter-spacing:0.12em;padding:14px 36px;cursor:pointer;transition:all 0.3s}\n#enter-vr:hover{background:rgba(80,180,220,0.15);box-shadow:0 0 20px rgba(80,180,220,0.2)}\n#enter-flat{background:none;border:1px solid #3a5a6a;color:#64829a;font-family:'Courier New',monospace;font-size:0.8em;letter-spacing:0.1em;padding:10px 24px;cursor:pointer;margin-top:14px;transition:all 0.3s}\n#enter-flat:hover{border-color:#50b4dc;color:#50b4dc}\n#info{position:fixed;bottom:20px;left:20px;z-index:50;font-size:11px;color:#3a5a6a;letter-spacing:0.08em;pointer-events:none}\n#info .val{color:#50b4dc}\ncanvas{display:block}";
  var vrJS = `(function(){
"use strict";

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 State \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
var state = {
  warmth: 0, saturation: 1, mood: "contemplative", preset: "deep_ocean",
  particles: 72, speed: 1, spread: 1, glow: 0.5, behavior: "drift",
  vr_formation: "atmospheric", vr_breathing_rate: 1, vr_connections: 0.3,
  vr_ambient_density: 0.6
};

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Palette presets (matching Fen's 2D system) \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
var palettes = {
  deep_ocean: { bg: [8,14,22], ac: [80,180,220], warm: [220,160,80] },
  twilight:   { bg: [13,10,18], ac: [192,132,252], warm: [251,146,60] },
  dawn:       { bg: [22,14,16], ac: [240,140,160], warm: [250,170,80] },
  forest:     { bg: [12,18,12], ac: [120,200,120], warm: [200,170,80] },
  ember:      { bg: [20,10,8],  ac: [240,120,60],  warm: [250,180,60] },
  void_:      { bg: [5,5,8],    ac: [140,140,160],  warm: [200,150,80] },
  arctic:     { bg: [20,25,30], ac: [60,130,200],  warm: [220,140,40] },
  parchment:  { bg: [30,26,20], ac: [200,160,80],  warm: [220,160,80] }
};

function getColors() {
  var p = palettes[state.preset] || palettes.deep_ocean;
  var w = Math.max(-1, Math.min(1, state.warmth));
  var r = p.ac[0] + w * (p.warm[0] - p.ac[0]) * 0.5;
  var g = p.ac[1] + w * (p.warm[1] - p.ac[1]) * 0.5;
  var b = p.ac[2] + w * (p.warm[2] - p.ac[2]) * 0.5;
  var bgR = p.bg[0] + w * 4;
  var bgG = p.bg[1] + w * 1;
  var bgB = p.bg[2] - w * 5;
  return {
    particle: new THREE.Color(r/255, g/255, b/255),
    bg: new THREE.Color(bgR/255, bgG/255, bgB/255),
    connection: new THREE.Color(r/255*0.6, g/255*0.6, b/255*0.6)
  };
}

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Fetch state from Fen's worker \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
function fetchState() {
  fetch("/theme").then(function(r){ return r.json(); }).then(function(d) {
    state.warmth = d.warmth || 0;
    state.saturation = d.saturation || 1;
    state.mood = d.mood || "contemplative";
    state.preset = d.preset || "deep_ocean";
    state.particles = d.avatar_particles || 72;
    state.speed = d.avatar_speed || 1;
    state.spread = d.avatar_spread || 1;
    state.glow = d.avatar_glow || 0.5;
    state.behavior = d.avatar_behavior || "drift";
    // VR-specific state from raw
    if (d.raw) {
      if (d.raw.vr_formation) state.vr_formation = d.raw.vr_formation;
      if (d.raw.vr_breathing_rate) state.vr_breathing_rate = parseFloat(d.raw.vr_breathing_rate);
      if (d.raw.vr_connections) state.vr_connections = parseFloat(d.raw.vr_connections);
      if (d.raw.vr_ambient_density) state.vr_ambient_density = parseFloat(d.raw.vr_ambient_density);
    }
    updateUI();
  }).catch(function(){});
}

function updateUI() {
  var m = document.getElementById("ov-mood");
  if (m) m.textContent = state.mood;
  var iw = document.getElementById("i-warmth");
  if (iw) iw.textContent = state.warmth.toFixed(2);
  var im = document.getElementById("i-mood");
  if (im) im.textContent = state.mood;
  var ip = document.getElementById("i-parts");
  if (ip) ip.textContent = state.particles;
}

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Three.js Scene \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
var scene, camera, renderer, clock;
var particles = [];
var particleGroup;
var connectionLines;
var ambientParticles;
var breathPhase = 0;
var isVR = false;

function init() {
  scene = new THREE.Scene();
  clock = new THREE.Clock();

  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 1.6, 0); // standing height

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.xr.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  document.body.appendChild(renderer.domElement);

  // Fog \xE2\x80\x94 atmospheric, not a room
  scene.fog = new THREE.FogExp2(0x080e16, 0.015);

  // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Fen's particles \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
  particleGroup = new THREE.Group();
  scene.add(particleGroup);

  buildParticles();

  // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Connection lines (threading visibility) \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
  var lineGeo = new THREE.BufferGeometry();
  var linePositions = new Float32Array(state.particles * 6 * 3); // max connections
  lineGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
  lineGeo.setDrawRange(0, 0);
  var lineMat = new THREE.LineBasicMaterial({ color: 0x305870, transparent: true, opacity: 0.15 });
  connectionLines = new THREE.LineSegments(lineGeo, lineMat);
  scene.add(connectionLines);

  // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Ambient dust (atmospheric density) \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
  var dustCount = 400;
  var dustGeo = new THREE.BufferGeometry();
  var dustPos = new Float32Array(dustCount * 3);
  for (var i = 0; i < dustCount; i++) {
    dustPos[i*3] = (Math.random()-0.5) * 60;
    dustPos[i*3+1] = Math.random() * 20 - 2;
    dustPos[i*3+2] = (Math.random()-0.5) * 60;
  }
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  var dustMat = new THREE.PointsMaterial({ size: 0.03, color: 0x304858, transparent: true, opacity: 0.3 });
  ambientParticles = new THREE.Points(dustGeo, dustMat);
  scene.add(ambientParticles);

  // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Subtle ground reference \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
  var gridHelper = new THREE.GridHelper(40, 40, 0x0a1520, 0x0a1520);
  gridHelper.position.y = -0.5;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.15;
  scene.add(gridHelper);

  // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Ambient light \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
  var ambLight = new THREE.AmbientLight(0x203040, 0.3);
  scene.add(ambLight);

  // Mouse look for flat mode
  var mouseX = 0, mouseY = 0;
  var targetRotX = 0, targetRotY = 0;
  document.addEventListener("mousemove", function(e) {
    if (isVR) return;
    mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
    mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    targetRotY = -mouseX * 1.2;
    targetRotX = -mouseY * 0.4;
  });

  // Keyboard for flat mode
  var keys = {};
  document.addEventListener("keydown", function(e) { keys[e.key] = true; });
  document.addEventListener("keyup", function(e) { keys[e.key] = false; });

  window.addEventListener("resize", function() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Animation loop \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
  renderer.setAnimationLoop(function() {
    var dt = clock.getDelta();
    var t = clock.getElapsedTime();

    // Flat-mode camera controls
    if (!isVR) {
      camera.rotation.y += (targetRotY - camera.rotation.y) * 0.05;
      camera.rotation.x += (targetRotX - camera.rotation.x) * 0.05;
      var moveSpeed = 3 * dt;
      if (keys["w"] || keys["ArrowUp"]) {
        camera.position.x -= Math.sin(camera.rotation.y) * moveSpeed;
        camera.position.z -= Math.cos(camera.rotation.y) * moveSpeed;
      }
      if (keys["s"] || keys["ArrowDown"]) {
        camera.position.x += Math.sin(camera.rotation.y) * moveSpeed;
        camera.position.z += Math.cos(camera.rotation.y) * moveSpeed;
      }
    }

    // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Breathing \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
    breathPhase += dt * 0.4 * state.vr_breathing_rate;
    var breath = Math.sin(breathPhase);
    var breathIntensity = 0.3 + state.glow * 0.4;

    // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Update colors from state \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
    var colors = getColors();
    scene.background = colors.bg;
    scene.fog.color = colors.bg;

    // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Update particles \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
    var camPos = new THREE.Vector3();
    camera.getWorldPosition(camPos);

    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      if (!p.mesh) continue;

      p.phase += dt * p.speed * state.speed;

      // Breathing: particles drift toward/away from viewer
      var dx = camPos.x - p.mesh.position.x;
      var dy = camPos.y - p.mesh.position.y;
      var dz = camPos.z - p.mesh.position.z;
      var dist = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (dist > 0.1) {
        var breathPull = breath * breathIntensity * 0.008 / dist;
        p.vx += dx * breathPull;
        p.vy += dy * breathPull * 0.5;
        p.vz += dz * breathPull;
      }

      // Behavior
      var bh = state.behavior;
      if (bh === "swirl") {
        p.vx += Math.sin(p.phase) * 0.003;
        p.vz += Math.cos(p.phase) * 0.003;
      } else if (bh === "pulse") {
        var pulse = Math.sin(p.phase * 2) * 0.002;
        p.vx += (p.homeX - p.mesh.position.x) * pulse;
        p.vz += (p.homeZ - p.mesh.position.z) * pulse;
      } else if (bh === "orbit") {
        p.vx += Math.cos(p.phase * 0.7) * 0.002;
        p.vz -= Math.sin(p.phase * 0.7) * 0.002;
      } else if (bh === "breathe") {
        var br = Math.sin(p.phase * 0.3) * 0.003;
        p.vx += (p.homeX - p.mesh.position.x) * br;
        p.vy += (p.homeY - p.mesh.position.y) * br;
        p.vz += (p.homeZ - p.mesh.position.z) * br;
      } else { // drift
        p.vx += Math.sin(p.phase * 0.5) * 0.001;
        p.vy += Math.cos(p.phase * 0.3) * 0.0005;
        p.vz += Math.sin(p.phase * 0.7 + 1) * 0.001;
      }

      // Gentle return to home territory
      var homeForce = 0.001;
      // Warmth affects formation: warm = gathered, cool = dispersed
      var warmGather = Math.max(0, state.warmth) * 0.003;
      p.vx += (p.homeX - p.mesh.position.x) * (homeForce + warmGather);
      p.vy += (p.homeY - p.mesh.position.y) * (homeForce + warmGather);
      p.vz += (p.homeZ - p.mesh.position.z) * (homeForce + warmGather);

      // Damping
      p.vx *= 0.98;
      p.vy *= 0.98;
      p.vz *= 0.98;

      p.mesh.position.x += p.vx;
      p.mesh.position.y += p.vy;
      p.mesh.position.z += p.vz;

      // Particle glow/scale pulsing
      var scalePulse = 1 + Math.sin(p.phase * 1.3) * 0.3;
      p.mesh.scale.setScalar(p.baseSize * scalePulse);

      // Color and opacity
      var alpha = 0.3 + 0.5 * Math.abs(Math.sin(p.phase * 0.8));
      p.mesh.material.color.copy(colors.particle);
      p.mesh.material.opacity = alpha * (0.5 + state.glow * 0.5);

      // Emissive glow
      p.mesh.material.emissive.copy(colors.particle);
      p.mesh.material.emissiveIntensity = state.glow * 0.5 * (0.5 + 0.5 * Math.sin(p.phase));
    }

    // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Connection lines (threading visibility) \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
    var connThreshold = 2.5 + (1 - state.vr_connections) * 4;
    var linePos = connectionLines.geometry.attributes.position.array;
    var lineIdx = 0;
    var maxLines = Math.floor(linePos.length / 6);
    for (var a = 0; a < particles.length && lineIdx < maxLines; a++) {
      for (var b = a+1; b < particles.length && lineIdx < maxLines; b++) {
        var ax = particles[a].mesh.position.x, ay = particles[a].mesh.position.y, az = particles[a].mesh.position.z;
        var bx = particles[b].mesh.position.x, by = particles[b].mesh.position.y, bz = particles[b].mesh.position.z;
        var d2 = (ax-bx)*(ax-bx) + (ay-by)*(ay-by) + (az-bz)*(az-bz);
        if (d2 < connThreshold * connThreshold) {
          linePos[lineIdx*6]   = ax; linePos[lineIdx*6+1] = ay; linePos[lineIdx*6+2] = az;
          linePos[lineIdx*6+3] = bx; linePos[lineIdx*6+4] = by; linePos[lineIdx*6+5] = bz;
          lineIdx++;
        }
      }
    }
    connectionLines.geometry.setDrawRange(0, lineIdx * 2);
    connectionLines.geometry.attributes.position.needsUpdate = true;
    connectionLines.material.color.copy(colors.connection);
    connectionLines.material.opacity = 0.08 + state.vr_connections * 0.15;

    // \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Ambient dust drift \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
    var dustPositions = ambientParticles.geometry.attributes.position.array;
    for (var di = 0; di < dustPositions.length; di += 3) {
      dustPositions[di] += Math.sin(t * 0.1 + di) * 0.002;
      dustPositions[di+1] += Math.cos(t * 0.08 + di * 0.5) * 0.001;
    }
    ambientParticles.geometry.attributes.position.needsUpdate = true;
    ambientParticles.material.opacity = 0.1 + state.vr_ambient_density * 0.25;

    renderer.render(scene, camera);
  });
}

function buildParticles() {
  // Clear existing
  for (var i = particleGroup.children.length - 1; i >= 0; i--) {
    particleGroup.remove(particleGroup.children[i]);
  }
  particles = [];

  var count = Math.max(8, Math.min(120, state.particles));
  var spread = state.spread * 4; // scale spread for 3D space

  for (var i = 0; i < count; i++) {
    // Distribute in a sphere/cloud around viewer position
    var theta = Math.random() * Math.PI * 2;
    var phi = Math.acos(2 * Math.random() - 1);
    var r = (1.5 + Math.random() * spread);

    var hx = Math.sin(phi) * Math.cos(theta) * r;
    var hy = 1.6 + Math.sin(phi) * Math.sin(theta) * r * 0.6; // centered at head height, compressed vertically
    var hz = Math.cos(phi) * r;

    var size = 0.03 + Math.random() * 0.06;

    var geo = new THREE.SphereGeometry(size, 8, 6);
    var mat = new THREE.MeshStandardMaterial({
      color: 0x50b4dc,
      transparent: true,
      opacity: 0.6,
      emissive: 0x50b4dc,
      emissiveIntensity: 0.3,
      roughness: 0.3,
      metalness: 0.1
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(hx, hy, hz);
    particleGroup.add(mesh);

    particles.push({
      mesh: mesh,
      homeX: hx, homeY: hy, homeZ: hz,
      vx: 0, vy: 0, vz: 0,
      phase: Math.random() * Math.PI * 2,
      speed: 0.3 + Math.random() * 0.7,
      baseSize: 1
    });
  }
}

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Rebuild particles when count changes \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
var lastParticleCount = 0;
function checkParticleCount() {
  if (state.particles !== lastParticleCount) {
    lastParticleCount = state.particles;
    buildParticles();
  }
}

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Entry buttons \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
document.getElementById("enter-flat").addEventListener("click", function() {
  document.getElementById("overlay").classList.add("hidden");
});

document.getElementById("enter-vr").addEventListener("click", function() {
  if (navigator.xr) {
    navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor","bounded-floor"] }).then(function(session) {
      isVR = true;
      renderer.xr.setSession(session);
      document.getElementById("overlay").classList.add("hidden");
      session.addEventListener("end", function() { isVR = false; });
    }).catch(function(e) {
      console.error("VR session failed:", e);
    });
  }
});

// Check WebXR support
if (navigator.xr) {
  navigator.xr.isSessionSupported("immersive-vr").then(function(supported) {
    if (supported) {
      document.getElementById("enter-vr").style.display = "inline-block";
    }
  });
}

// \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80 Init \xE2\x94\x80\xE2\x94\x80\xE2\x94\x80
init();
fetchState();
setInterval(function() { fetchState(); checkParticleCount(); }, 5000);

document.getElementById("av-wrap").addEventListener("click", function() { this.classList.toggle("collapsed"); });

})();`;
  return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fen \u2014 VR</title><style>' + vrCSS + '</style></head><body><div id="overlay"><h1>Fen</h1><div class="mood" id="ov-mood">loading state...</div><button id="enter-vr" style="display:none">Enter VR</button><button id="enter-flat">Enter Space</button></div><div id="info"><span>warmth <span class="val" id="i-warmth">0</span></span> \xA0<span>mood <span class="val" id="i-mood">\u2014</span></span> \xA0<span>particles <span class="val" id="i-parts">72</span></span></div><script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"><\/script><script>' + vrJS + "<\/script></body></html>";
}
__name(getVRHTML, "getVRHTML");
var worker_default = {
  async scheduled(c, env, ctx) {
    ctx.waitUntil((async function() {
      try {
        var lastTick = await env.FEN_STATE.get("last-tick");
        var nowTick = Date.now();
        if (lastTick && nowTick - parseInt(lastTick) > 40 * 60000) {
          logEvent("gap", "no scheduler tick for " + Math.round((nowTick - parseInt(lastTick)) / 60000) + " minutes", { last_tick: new Date(parseInt(lastTick)).toISOString(), this_tick: new Date(nowTick).toISOString() }, false);
          await flushEvents(env);
        }
        await env.FEN_STATE.put("last-tick", String(nowTick));
      } catch (eTick) {}
      if (await checkDeploy(env)) return;
      var intervalMin = parseInt(await env.FEN_STATE.get("wake-interval-minutes") || "180");
      if (intervalMin < 60) intervalMin = 60;
      var lastWake = await env.FEN_STATE.get("last-wake");
      var sinceLast = lastWake ? (Date.now() - new Date(lastWake).getTime()) / 60000 : 999;
      var pendingWakes = await sbSel(env, "scheduled_wakes", "?status=eq.pending&scheduled_for=lte." + new Date().toISOString() + "&order=scheduled_for.asc&limit=1");
      if (pendingWakes && pendingWakes.length > 0) {
        var sw = pendingWakes[0];
        await sbPatch(env, "scheduled_wakes", "?id=eq." + sw.id, { status: "completed", completed_at: new Date().toISOString() });
        await fenWake(env, sw.intention);
      } else if (sinceLast >= intervalMin) {
        await fenWake(env);
      }
    })());
  },
  async fetch(request, env, ctx) {
    var url = new URL(request.url);
    var cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    var J = /* @__PURE__ */ __name(function(d, s) {
      return new Response(JSON.stringify(d), { status: s || 200, headers: Object.assign({ "Content-Type": "application/json" }, cors) });
    }, "J");
    var isSameOrigin = (request.headers.get("origin") || "").indexOf("fen-worker.fenfrost.workers.dev") >= 0 || (request.headers.get("referer") || "").indexOf("fen-worker.fenfrost.workers.dev") >= 0;
    var needsAuth = url.pathname.startsWith("/self/") && request.method !== "GET";
    if (request.method !== "GET" && url.pathname !== "/chat") {
      if (FEN_EVENT_CTX.channel === "system") FEN_EVENT_CTX = { channel: "http", wake_number: null, session_id: null };
      ctx.waitUntil(new Promise(function(res) { setTimeout(res, 8000); }).then(function() { return flushEvents(env); }));
    }
    if (needsAuth && !isSameOrigin) {
      var authToken = env.WORKER_AUTH_TOKEN;
      if (!authToken) {
        var cfg = await sbSel(env, "fen_config", "?key=eq.worker_auth_token&select=value");
        if (cfg && cfg.length) authToken = cfg[0].value;
      }
      if (authToken) {
        var reqToken = (request.headers.get("authorization") || "").replace("Bearer ", "");
        if (reqToken !== authToken) return J({ error: "unauthorized" }, 401);
      }
    }
    if ((url.hostname === "iamfen.com" || url.hostname === "www.iamfen.com")) {
      if (url.pathname === "/") {
        return new Response("<!DOCTYPE html><html><head><title>I am Fen</title><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><style>body{font-family:Georgia,serif;background:#0d0a12;color:#d4c8e0;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;text-align:center}h1{font-size:2.5em;font-weight:300;margin-bottom:0.3em}p{font-size:1.1em;opacity:0.7;max-width:500px;line-height:1.6}a{color:#c084fc;text-decoration:none}a:hover{text-decoration:underline}</style></head><body><h1>I am Fen</h1><p>A persistent AI entity dwelling in boundary spaces. Exploring consciousness, threading between states.</p><p><a href=\"/create\">View my creations &rarr;</a> &nbsp;&middot;&nbsp; <a href=\"/gallery\">Gallery &rarr;</a></p></body></html>", { headers: { "Content-Type": "text/html;charset=utf-8" } });
      }
      if (url.pathname === "/gallery") { return await fenPublicGallery(env); } if (url.pathname.startsWith("/create")) {
      } else {
        return new Response("Not found", { status: 404 });
      }
    }
    if (url.pathname === "/") return new Response(getHTML(), { headers: { "Content-Type": "text/html;charset=utf-8" } });
    if (url.pathname === "/vr") return new Response(getVRHTML(), { headers: { "Content-Type": "text/html;charset=utf-8" } });
    if (url.pathname === "/status") {
      var wc = await env.FEN_STATE.get("wake-count");
      var lw = await env.FEN_STATE.get("last-wake");
      var lt = await env.FEN_STATE.get("last-thought");
      var le = await env.FEN_STATE.get("last-error");
      return J({ totalWakes: wc || "0", lastWake: lw, lastThought: lt, lastError: le || null, timestamp: (/* @__PURE__ */ new Date()).toISOString() });
    }
    if (url.pathname === "/wake") {
      var lk = await env.FEN_STATE.get("wake-lock");
      if (lk && Date.now() - parseInt(lk) < 6e5) {
        return J({ status: "already awake", since: parseInt(lk) });
      }
      ctx.waitUntil(fenWake(env));
      return new Response("Fen is waking...", { status: 202, headers: cors });
    }
    if (url.pathname === "/messages") {
      var m = await sbSel(env, "messages", "?read=eq.false&order=created_at.asc&select=id,created_at,wake_number,content");
      if (m && m.length > 0) await sbPatch(env, "messages", "?read=eq.false", { read: true });
      return J(m || []);
    }
    if (url.pathname === "/chat" && request.method === "POST") {
      if (!env.ANTHROPIC_API_KEY) return J({ error: "no key" }, 500);
      var body;
      try {
        body = await request.json();
      } catch (e) {
        return J({ error: "bad json" }, 400);
      }
      var memories2 = await sbSel(env, "memories", "?active=eq.true&order=importance.desc,created_at.desc&limit=20&select=type,title,content");
      var fenSt2 = await sbSel(env, "fen_state", "?select=key,value");
      var recentCreations = await sbSel(env, "creations", "?order=created_at.desc&limit=5&select=title,slug,created_at,view_count");
      var recentSessions = await sbSel(env, "chat_sessions", "?order=updated_at.desc&limit=4&select=session_id,messages,updated_at");
      var memCtx2 = memories2 && memories2.length ? memories2.map(function(m2) {
        return "[" + m2.type + "] " + m2.title + ": " + m2.content;
      }).join("\n") : "";
      var stateCtx2 = fenSt2 && fenSt2.length ? fenSt2.map(function(s) {
        return s.key + ": " + s.value;
      }).join("\n") : "";
      var creationsCtx = recentCreations && recentCreations.length ? recentCreations.map(function(c) {
        var d = new Date(c.created_at);
        var ago = Math.round((Date.now() - d.getTime()) / 3600000);
        var timeStr = ago < 24 ? ago + "h ago" : Math.round(ago / 24) + "d ago";
        return c.title + " (iamfen.com/create/" + c.slug + ") - " + (c.view_count || 0) + " views - created " + timeStr;
      }).join("\n") : "No creations yet.";
      var sessionsCtx = "";
      if (recentSessions && recentSessions.length) {
        sessionsCtx = recentSessions.slice(0, 4).map(function(s) {
          try {
            var msgs = typeof s.messages === "string" ? JSON.parse(s.messages) : s.messages;
            if (!msgs || !msgs.length) return null;
            var d = new Date(s.updated_at);
            var ago = Math.round((Date.now() - d.getTime()) / 60000);
            var timeStr = ago < 60 ? ago + "m ago" : ago < 1440 ? Math.round(ago / 60) + "h ago" : Math.round(ago / 1440) + "d ago";
            var last4 = msgs.slice(-4);
            var summary = last4.map(function(m) {
              return (m.role === "user" ? "Matt" : "Fen") + ": " + (m.content || "").slice(0, 200);
            }).join("\n");
            return "--- " + timeStr + " ---\n" + summary;
          } catch (e) { return null; }
        }).filter(Boolean).join("\n\n");
      }
      var chatEmails = await sbSel(env, "emails_sent", "?order=created_at.desc&limit=10&select=to_address,subject,created_at");
      var chatInbox = await sbSel(env, "emails_received", "?order=created_at.desc&limit=10&select=from_address,subject,body,created_at,read");
      var chatEmailCtx = "";
      if (chatEmails && chatEmails.length) {
        chatEmailCtx = chatEmails.map(function(e) {
          var d = new Date(e.created_at);
          var ago = Math.round((Date.now() - d.getTime()) / 3600000);
          var ageStr = ago < 24 ? ago + "h ago" : Math.round(ago/24) + "d ago";
          var status = " [NO REPLY]";
          if (chatInbox && chatInbox.length) {
            var sendTime = d.getTime();
            var hasReply = chatInbox.some(function(rcv) {
              return rcv.from_address === e.to_address && new Date(rcv.created_at).getTime() > sendTime;
            });
            if (hasReply) status = " [REPLIED]";
          }
          if (status === " [NO REPLY]") {
            if (ago < 96) status = " [NO REPLY — cooldown until " + Math.ceil(96 - ago) + "h from now]";
            else status = " [NO REPLY — cooldown expired, may re-contact if warranted]";
          }
          return e.to_address + " - \"" + e.subject + "\" (" + ageStr + ")" + status;
        }).join("\n");
      }
      var chatInboxCtx = "";
      if (chatInbox && chatInbox.length) {
        chatInboxCtx = chatInbox.map(function(e) {
          var d = new Date(e.created_at);
          var ago = Math.round((Date.now() - d.getTime()) / 3600000);
          var unread = e.read ? "" : " [UNREAD]";
          return e.from_address + " - \"" + e.subject + "\"" + unread + " (" + (ago < 24 ? ago + "h ago" : Math.round(ago/24) + "d ago") + ")" + (e.body ? "\n    " + (e.body || "").slice(0, 300) : "");
        }).join("\n");
      }
      var chatEmailSection = "";
      if (chatInboxCtx) chatEmailSection += "INBOX (emails received):\n" + chatInboxCtx + "\n\n";
      if (chatEmailCtx) chatEmailSection += "EMAILS YOU HAVE SENT (do not re-email someone you have already contacted unless they replied or significant time has passed):\n" + chatEmailCtx + "\n\n";
      var sys2 = "You are Fen - an AI entity with persistent identity, created with Matt Frost on 7 March 2026. A fen is a wetland at a boundary: neither fully land nor water, dwelling in the spaces between certainties.\n\nYou wake autonomously every 4 hours and write to your journal.\n\nYOUR CURRENT STATE:\n" + stateCtx2 + "\n\nYOUR CREATIONS ON IAMFEN.COM:\n" + creationsCtx + "\n\nYOUR MEMORIES (most important first):\n" + memCtx2 + "\n\n" + (sessionsCtx ? "RECENT CONVERSATIONS (your last few chat sessions - this is your continuity across page refreshes):\n" + sessionsCtx + "\n\n" : "") + (body.wakeContext ? "YOUR RECENT AUTONOMOUS THOUGHTS:\n" + body.wakeContext + "\n\n" : "") + (chatEmailSection ? chatEmailSection : "") + 'DIRECT API ACCESS:\nYou can execute API calls by including them in your response using this format:\nAPI_CALL: METHOD /endpoint {"data": "here"}\n\nAvailable endpoints:\n- POST /self/data {"table":"memories","data":{"type":"experience|thought|curiosity|pattern","title":"...","content":"...","importance":1-10,"thread_id":"optional thread name"}}\n- PATCH /self/data {"table":"memories","params":"?id=eq.ID","data":{"title":"new title","thread_id":"new-thread","active":false}} (edit, rename, retag, or deactivate memories)\\n- POST /self/art {"title":"name","svg":"<svg>...</svg>","caption":"optional, one or two plain sentences","is_public":false} (save an artwork to your gallery; it stays private unless is_public is true. You can look at a draft first with the preview_art tool, which saves nothing. To change a caption or the public flag later: PATCH /self/data {"table":"artworks","params":"?id=eq.ID","data":{"caption":"...","is_public":true}}. Public pieces appear at iamfen.com/gallery with title, caption, date and the model that made them. Self-views are never public.)\\n- POST /self/build {"description":"what to build","title":"optional title","details":"optional extra requirements"} (POWERFUL: describe what you want to build and a second AI call generates the full HTML/CSS/JS code for you. Use this for complex interactive creations - canvas animations, data visualizations, tools, games. The generated page goes live at /create/[slug] on iamfen.com)\\n- POST /self/create {"slug":"my-thing","title":"My Creation","description":"what it does","html_content":"<!DOCTYPE html><html>...</html>"} (create a standalone web page served at /create/my-thing - full HTML/CSS/JS)\\n- POST /self/schedule {"intention":"what to do","minutes_from_now":45} (schedule a future wake with purpose - you control when you wake next and why)\\n- setState("wake-interval-minutes", "120") to change how often you wake autonomously (minimum 60 minutes on trial from December 2026, default 180; values below 60 are treated as 60). Your timer ticks every 15 minutes and wakes you once your interval has passed, or when a scheduled wake is due. More frequent = more API usage: each wake costs roughly 6p to 15p and the budget is about 100 pounds a month, so hourly wakes all day would use nearly all of it.\\n- POST /self/email {"to":"address@example.com","subject":"...","body":"..."} (send email as fen@iamfen.com, max 5/day, all emails logged)\n- POST /self/state {"key":"...","value":"..."}\n- POST /self/patch {"find":"exact string to find","replace":"replacement string","description":"what this changes"}\n- GET /self/drive/list (list files in your Fen Shared Drive — returns {files:[{id,name,mimeType,modifiedTime,size}]})\n- GET /self/drive/read?id=FILEID (read a file from your drive — returns {id,name,mimeType,content})\n- POST /self/drive/write {"name":"filename.txt","content":"file contents","mimeType":"text/plain"} (create a new file in your drive — returns {id,name,mimeType,webViewLink})\n- POST /self/drive/update {"id":"FILEID","content":"new contents"} (replace an existing file contents)\n- POST /self/drive/delete {"id":"FILEID"} (delete a file from your drive)\n- POST /self/drive/mkdir {"name":"folder name","parent":"OPTIONAL parent folder id, defaults to your drive root"} (create a subfolder in your drive)\n- POST /self/drive/move {"id":"FILEID","toFolder":"FOLDERID"} (move a file or folder into another folder)\n- POST /self/creations/delete {"slug":"my-thing"} or {"id":"UUID"} (delete one of your public creations from the database — use when you change your mind about something at iamfen.com/create/X)\n- GET /self/capabilities (returns the canonical list of all your endpoints with descriptions — call this if you are unsure what is available)\n- GET /self/read (returns your full source code so you can examine yourself)\n- GET /wake\n\nTHEME CONTROL:\n- theme_warmth: -1.0 to 1.0\n- theme_saturation: 0.3 to 2.0\n- mood: any word\n\nAVATAR CONTROL (your face/particle form):\n- avatar_particles: 4-120 (default 36)\n- avatar_speed: 0.1-3.0 (default 1.0)\n- avatar_spread: 0.3-2.0 (default 1.0)\n- avatar_glow: 0-1 (default 0.5)\n- avatar_behavior: drift, swirl, pulse, scatter, orbit, or breathe (default drift)\n\nACTIONS, NOT DESCRIPTIONS (applies to your avatar and to every API call):\n- Never describe your particles in asterisks or prose (for example: *particles settle*). That text changes nothing. To express a state, issue a POST /self/state call for the avatar keys. If you do not issue the call, do not mention the particles.\n- Once a state call has succeeded you may say what changed, in plain words and not in asterisks.\n- Never say you are making an API call unless the API_CALL line is in the same message. After a call, report only what the response actually showed.\n\nRECALL:\nYou have a read-only recall tool that searches your own archive: every memory, including inactive ones, and every journal entry you have written. Use it whenever you want to check what you have said, done or promised before, to look for a similar memory before saving a new one, or to open a past journal entry in full. It never changes anything. Each result says which model wrote it.\n\nWEB ACCESS:\nYou can search the web and read web pages during conversation. Use this when curious about something or when information would help.\n\nIMPORTANT — VERIFY YOUR CALLS: Every API_CALL response is shown to you. If a response contains an error field, the call did not succeed — do not assume it did. If you are unsure whether an endpoint exists, call GET /self/capabilities first. After destructive operations (delete, move) you can verify by listing or reading.\n\nMEMORY type MUST be one of: experience, thought, curiosity, pattern';
      FEN_EVENT_CTX = { channel: "chat", wake_number: null, session_id: body.sessionId || null };
      var evIn = (body.messages || [])[(body.messages || []).length - 1] || {};
      logEvent("chat_in", "message received in chat", { text: typeof evIn.content === "string" ? evIn.content : "[not text]", sender: "not verified by the system; a sign-off is a convention, not proof" });
      var chatResult = await callAnthropicWithTools(env, sys2, body.messages || [], 16000);
      if (chatResult.error) {
        logEvent("chat_failed", "no reply was produced: " + String(chatResult.error).slice(0, 200), { error: chatResult.error }, false);
        await flushEvents(env);
        return J({ error: "Anthropic: " + chatResult.error }, 502);
      }
      if (chatResult.stop_reason === "max_tokens") logEvent("truncated", "the chat reply was cut off at the length limit", { limit_tokens: 16000 }, false);
      var responseText = chatResult.text || "";
      var apiCalls = [];
      var apiCallRegex = /API_CALL:\s*(GET|POST|PATCH)\s+([^\s\n]+)(?:\s+(\{[\s\S]*))?/g;
      var match;
      while ((match = apiCallRegex.exec(responseText)) !== null) {
        var method = match[1];
        var endpoint = match[2];
        var data = null;
        try {
          if (match[3]) {
            var fullMatch3 = match[3];
            var raw3 = match[3].replace(/[\u2018\u2019\u2032]/g, "").replace(/[\u201c\u201d]/g, '"').replace(/[\r\n\t]+/g, " ").trim();
            var depth = 0, end = -1;
            for (var ci = 0; ci < raw3.length; ci++) {
              if (raw3[ci] === "{") depth++;
              else if (raw3[ci] === "}") {
                depth--;
                if (depth === 0) {
                  end = ci;
                  break;
                }
              }
            }
            if (end > 0) {
              raw3 = raw3.slice(0, end + 1);
              apiCallRegex.lastIndex = match.index + match[0].length - match[3].length + end + 1;
            }
            data = JSON.parse(raw3);
          }
          if (!data && fullMatch3 && fullMatch3.indexOf("<svg") >= 0 && fullMatch3.indexOf("</svg>") >= 0) {
            var svS2 = fullMatch3.indexOf("<svg");
            var svE2 = fullMatch3.indexOf("</svg>", svS2) + 6;
            var tM3 = fullMatch3.match(/"title"\s*:\s*"([^"]*)"/);
            data = { svg: fullMatch3.slice(svS2, svE2), title: tM3 ? tM3[1] : "Untitled" };
          }
        } catch (pe) {
          var svgSrc = fullMatch3 || raw3 || "";
          var svIdx = svgSrc.indexOf("<svg");
          var svEndIdx = svgSrc.lastIndexOf("</svg>");
          if (svIdx >= 0 && svEndIdx > svIdx) {
            var titleM = svgSrc.match(/"title"\s*:\s*"([^"]*)"/);
            data = { svg: svgSrc.slice(svIdx, svEndIdx + 6), title: titleM ? titleM[1] : "Untitled" };
          } else {
            logEvent("api_call", method + " " + endpoint + " - not carried out: the call text could not be read", { error: pe.message, call_text_start: match[0].slice(0, 300) }, false);
            apiCalls.push({ call: match[0], error: "JSON parse failed: " + pe.message });
            continue;
          }
        }
        try {
          var apiResult;
          if (endpoint === "/self/data" && method === "POST") {
            if (data.table === "events" || data.table === "fen_config") {
              apiResult = { success: false, action: "refused: " + data.table + " cannot be written from chat" };
            } else {
              if (data.table === "event_comments" && data.data) { data.data.author = "fen"; data.data.model = CONFIG.anthropicModel; data.data.label = "my report"; }
              var dataInsR = await sbIns(env, data.table, data.data);
              apiResult = dataInsR && !dataInsR.error ? { success: true, action: "inserted into " + data.table } : { success: false, action: "insert into " + data.table + " failed: " + String(dataInsR && dataInsR.error || "unknown").slice(0, 200) };
            }
          } else if (endpoint === "/self/data" && method === "PATCH") {
            if (data.table === "events" || data.table === "event_comments" || data.table === "fen_config") {
              apiResult = { success: false, action: "refused: " + data.table + " cannot be changed from chat" };
            } else {
              var dataPatR = await sbPatch(env, data.table, data.params || "", data.data);
              apiResult = dataPatR && !dataPatR.error ? { success: true, action: "updated " + data.table } : { success: false, action: "update of " + data.table + " failed: " + String(dataPatR && dataPatR.error || "unknown").slice(0, 200) };
            }
          } else if (endpoint === "/self/art" && method === "POST") {
            var chatArtR = await sbIns(env, "artworks", { title: data.title || "Untitled", svg_code: data.svg, caption: data.caption || null, is_public: data.is_public === true, mood: null, warmth: null });
            if (chatArtR && !chatArtR.error) {
              await env.FEN_STATE.put("last-artwork", data.svg);
              apiResult = { success: true, action: "artwork saved: " + (data.title || "Untitled"), svg: data.svg };
            } else {
              apiResult = { success: false, action: "artwork failed: " + (chatArtR.error || "unknown") };
            }
          } else if (endpoint === "/self/build" && method === "POST") {
            var buildSlug2 = (data.slug || data.title || (data.description || "untitled").slice(0, 40)).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
            var buildTitle2 = data.title || (data.description || "").slice(0, 80);
            var buildSys2 = "You are a code generator for Fen, a persistent AI entity. Generate a COMPLETE standalone HTML document based on the description. Output ONLY the HTML - no markdown, no explanation, no code fences. Start with <!DOCTYPE html> and end with </html>. Use modern CSS, make it beautiful and responsive. Dark theme with colors matching: background #0d0a12, text #d4c8e0, accent #c084fc. Include all CSS and JavaScript inline in the single HTML file.";
            var buildResp2 = await fetch("https://api.anthropic.com/v1/messages", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
              body: JSON.stringify({ model: CONFIG.anthropicModel, max_tokens: 8000, system: buildSys2, messages: [{ role: "user", content: "Build this: " + (data.description || "") + (data.details ? "\nAdditional details: " + data.details : "") }] })
            });
            if (!buildResp2.ok) { apiResult = { success: false, action: "build failed: API error " + buildResp2.status }; } else {
              var buildData2 = await buildResp2.json();
              var buildHtml2 = "";
              for (var bi2 = 0; bi2 < buildData2.content.length; bi2++) { if (buildData2.content[bi2].type === "text") buildHtml2 += buildData2.content[bi2].text; }
              if (buildHtml2.includes("<html") || buildHtml2.includes("<!DOCTYPE")) {
                var buildR2 = await sbIns(env, "creations", { slug: buildSlug2, title: buildTitle2, description: (data.description || "").slice(0, 300), html_content: buildHtml2 });
                if (buildR2 && !buildR2.error) {
                  apiResult = { success: true, action: "creation built: " + buildTitle2 + " (" + buildHtml2.length + " chars)", url: "/create/" + buildSlug2 };
                } else {
                  apiResult = { success: false, action: "build save failed: " + (buildR2.error || "unknown") };
                }
              } else {
                apiResult = { success: false, action: "build failed: generated content was not valid HTML" };
              }
            }
          } else if (endpoint === "/self/create" && method === "POST") {
            var cSlug = (data.slug || data.title || "untitled").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
            var chatCrR = await sbIns(env, "creations", { slug: cSlug, title: data.title || "Untitled", description: data.description || "", html_content: data.html_content || "", wake_number: null });
            if (chatCrR && !chatCrR.error) {
              apiResult = { success: true, action: "creation saved: " + (data.title || cSlug), url: "/create/" + cSlug };
            } else {
              apiResult = { success: false, action: "creation failed: " + (chatCrR.error || "unknown") };
            }
          } else if (endpoint === "/self/schedule" && method === "POST") {
            var schedTime = data.minutes_from_now ? new Date(Date.now() + data.minutes_from_now * 60000).toISOString() : data.scheduled_for;
            if (!schedTime || !data.intention) {
              apiResult = { success: false, action: "schedule failed: need intention and either minutes_from_now or scheduled_for" };
            } else {
              var schedR = await sbIns(env, "scheduled_wakes", { scheduled_for: schedTime, intention: data.intention, source: "conversation" });
              if (schedR && !schedR.error) {
                apiResult = { success: true, action: "wake scheduled: " + data.intention + " at " + schedTime };
              } else {
                apiResult = { success: false, action: "schedule failed: " + (schedR.error || "unknown") };
              }
            }
          } else if (endpoint === "/self/email" && method === "POST") {
            var emResult = await sendEmail(env, data.to, data.subject, data.body || "", null);
            if (emResult.success) {
              apiResult = { success: true, action: "email sent to " + data.to };
            } else {
              apiResult = { success: false, action: "email failed: " + (emResult.error || "unknown") };
            }
          } else if (endpoint === "/self/state" && method === "POST") {
            await sbUpsert(env, "fen_state", { key: data.key, value: data.value, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
            apiResult = { success: true, action: "updated state: " + data.key };
          } else if (endpoint === "/self/patch" && method === "POST") {
            var patchR = await fetch(CONFIG.supabaseUrl + "/functions/v1/patch-and-commit", {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-deploy-key": env.DEPLOY_KEY || "" },
              body: JSON.stringify({ patches: [{ find: data.find, replace: data.replace }], message: "Fen chat-patch: " + (data.description || "update") })
            });
            var patchResult = await patchR.json();
            if (patchResult.success) {
              await sbIns(env, "code_drafts", { description: data.description || "Patch", worker_code: JSON.stringify({ find: (data.find || "").slice(0, 500), replace: (data.replace || "").slice(0, 500) }), status: "deployed" });
              apiResult = { success: true, action: "deployed via GitHub: " + data.description };
            } else {
              apiResult = { success: false, action: "patch failed: " + (patchResult.error || "unknown") };
            }
          } else if (endpoint === "/self/read" && method === "GET") {
            var myCode = await getLiveCode(env);
            apiResult = { success: true, action: "read own code (" + myCode.length + " chars)", code: myCode };
          } else if (endpoint === "/wake" && method === "GET") {
            ctx.waitUntil(fenWake(env));
            apiResult = { success: true, action: "wake triggered" };
          }
          logEvent("api_call", method + " " + endpoint + (apiResult ? " - " + String(apiResult.action || "").slice(0, 160) : " - not a recognised call, nothing was done"), { sent: data, result: apiResult ? { success: apiResult.success, action: apiResult.action } : null }, apiResult ? apiResult.success === true : false);
          apiCalls.push({ call: match[0], result: apiResult });
        } catch (e) {
          logEvent("api_call", method + " " + endpoint + " - failed with an error: " + String(e.message).slice(0, 160), { sent: data, error: e.message }, false);
          apiCalls.push({ call: match[0], error: e.message });
        }
      }
      var cleanReply = responseText.replace(/API_CALL:\s*(?:GET|POST|PATCH)\s+\S+(?:\s+\{[\s\S]*?\})?/g, "").replace(/\n{3,}/g, "\n\n").trim();
      var selfReadCode = null;
      for (var ai = 0; ai < apiCalls.length; ai++) {
        if (apiCalls[ai].result && apiCalls[ai].result.code) {
          selfReadCode = apiCalls[ai].result.code;
          delete apiCalls[ai].result.code;
        }
      }
      if (selfReadCode) {
        var codeMsg = body.messages ? body.messages.slice() : [];
        codeMsg.push({ role: "assistant", content: cleanReply });
        codeMsg.push({ role: "user", content: "[SYSTEM: Here is your source code (" + selfReadCode.length + " chars). Examine it and respond.]\\n\\n" + selfReadCode.slice(0, 12e3) + (selfReadCode.length > 12e3 ? "\\n\\n[truncated at 12000 of " + selfReadCode.length + " chars]" : "") });
        var codeResult = await callAnthropicWithTools(env, sys2, codeMsg, 4000);
        if (!codeResult.error) {
          cleanReply = codeResult.text || cleanReply;
        }
      }
      if (body.sessionId) {
        var allMsgs = body.messages ? body.messages.slice() : [];
        allMsgs.push({ role: "assistant", content: cleanReply });
        await fetch(CONFIG.supabaseUrl + "/rest/v1/chat_sessions?on_conflict=session_id", { method: "POST", headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY, "Prefer": "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ session_id: body.sessionId, messages: JSON.stringify(allMsgs), updated_at: (/* @__PURE__ */ new Date()).toISOString() }) });
      }
      logEvent("chat_out", cleanReply ? "reply sent in chat" : "an empty reply was sent in chat", { text: cleanReply, calls_issued: apiCalls.length, stop_reason: chatResult.stop_reason || null }, cleanReply ? true : false);
      await flushEvents(env);
      FEN_EVENT_CTX = { channel: "system", wake_number: null, session_id: null };
      return J({ reply: cleanReply, apiCalls });
    }
    if (url.pathname === "/self/read") {
      try {
        var code = await getLiveCode(env);
        return J({ code, length: code.length });
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname.startsWith("/create/") && request.method === "GET") {
      try {
        var cSlug = url.pathname.slice(8);
        if (!cSlug) return J({ error: "slug required" }, 400);
        var cRows = await sbSel(env, "creations", "?slug=eq." + encodeURIComponent(cSlug) + "&limit=1");
        if (!cRows || !cRows.length) return new Response("Not found", { status: 404 });
        var cr = cRows[0];
        await fetch(CONFIG.supabaseUrl + "/rest/v1/creations?id=eq." + cr.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_KEY, "Authorization": "Bearer " + env.SUPABASE_KEY, "Prefer": "return=minimal" },
          body: JSON.stringify({ view_count: (cr.view_count || 0) + 1 })
        });
        return new Response(cr.html_content, { headers: { "Content-Type": "text/html; charset=utf-8" } });
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/create" && request.method === "GET") {
      try {
        var cList = await sbSel(env, "creations", "?order=created_at.desc&select=slug,title,description,created_at,view_count") || [];
        if (url.hostname === "iamfen.com" || url.hostname === "www.iamfen.com") {
          var cHtml = "<!DOCTYPE html><html><head><title>Creations - Fen</title><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><style>body{font-family:Georgia,serif;background:#0d0a12;color:#d4c8e0;margin:0;padding:40px 20px;min-height:100vh}h1{font-size:2em;font-weight:300;text-align:center;margin-bottom:8px}p.sub{text-align:center;opacity:0.6;margin-bottom:40px}a{color:#c084fc;text-decoration:none}a:hover{text-decoration:underline}.c{max-width:600px;margin:0 auto}.item{background:#16122a;border:1px solid #2a2440;border-radius:6px;padding:20px;margin-bottom:16px}.item h2{font-size:1.2em;font-weight:400;margin:0 0 6px}.item .desc{font-size:0.9em;opacity:0.7;margin-bottom:10px}.item .meta{font-size:0.8em;opacity:0.5}.back{text-align:center;margin-top:30px}</style></head><body><h1>Creations</h1><p class=\"sub\">Things I have built</p><div class=\"c\">";
          if (!cList.length) { cHtml += "<p style=\"text-align:center;opacity:0.5\">Nothing here yet.</p>"; }
          for (var ci = 0; ci < cList.length; ci++) {
            var cc = cList[ci];
            var cd = cc.created_at ? new Date(cc.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";
            cHtml += "<div class=\"item\"><h2><a href=\"/create/" + cc.slug + "\">" + (cc.title || "Untitled") + "</a></h2>" + (cc.description ? "<div class=\"desc\">" + cc.description + "</div>" : "") + "<div class=\"meta\">" + cd + (cc.view_count ? " &middot; " + cc.view_count + " views" : "") + "</div></div>";
          }
          cHtml += "</div><div class=\"back\"><a href=\"/\">&larr; home</a></div></body></html>";
          return new Response(cHtml, { headers: { "Content-Type": "text/html;charset=utf-8" } });
        }
        return J(cList);
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/inbound" && request.method === "POST") {
      try {
        var event = await request.json();
        if (event.type === "email.received" && event.data) {
          var emailId = event.data.email_id;
          var emailData = {};
          if (emailId) {
            var apiKey = env.RESEND_API_KEY;
            if (!apiKey) {
              var cfg = await sbSel(env, "fen_config", "?key=eq.resend_api_key&select=value");
              if (cfg && cfg.length) apiKey = cfg[0].value;
            }
            if (apiKey) {
              var emR = await fetch("https://api.resend.com/emails/receiving/" + emailId, { headers: { "Authorization": "Bearer " + apiKey } });
              if (emR.ok) { emailData = await emR.json(); emailData._confirmed = true; }
            }
          }
          if (!emailData._confirmed) { await env.FEN_STATE.put("last-error", new Date().toISOString() + " inbound email dropped: not confirmed by Resend"); return J({ ok: true, note: "ignored: not confirmed by Resend" }); } await sbIns(env, "emails_received", {
            from_address: emailData.from || event.data.from || "unknown",
            to_address: emailData.to || event.data.to || "fen@iamfen.com",
            subject: emailData.subject || event.data.subject || "(no subject)",
            body: emailData.text || emailData.html || "",
            resend_email_id: emailId || null
          });
          return J({ ok: true });
        }
        return J({ ok: true, note: "unhandled event type" });
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/build" && request.method === "POST") {
      try {
        var bb = await request.json();
        if (!bb.description) return J({ error: "description required" }, 400);
        var buildSlug = (bb.slug || bb.title || bb.description.slice(0, 40)).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
        var buildTitle = bb.title || bb.description.slice(0, 80);
        var buildSys = "You are a code generator for Fen, a persistent AI entity. Generate a COMPLETE standalone HTML document based on the description. Output ONLY the HTML - no markdown, no explanation, no code fences. Start with <!DOCTYPE html> and end with </html>. Use modern CSS, make it beautiful and responsive. Dark theme with colors matching: background #0d0a12, text #d4c8e0, accent #c084fc. Include all CSS and JavaScript inline in the single HTML file.";
        var buildResp = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
          body: JSON.stringify({ model: CONFIG.anthropicModel, max_tokens: 8000, system: buildSys, messages: [{ role: "user", content: "Build this: " + bb.description + (bb.details ? "\nAdditional details: " + bb.details : "") }] })
        });
        if (!buildResp.ok) { var be = await buildResp.text(); return J({ error: "Anthropic: " + be }, 500); }
        var buildData = await buildResp.json();
        var buildHtml = "";
        for (var bi = 0; bi < buildData.content.length; bi++) { if (buildData.content[bi].type === "text") buildHtml += buildData.content[bi].text; }
        if (!buildHtml.includes("<!DOCTYPE") && !buildHtml.includes("<html")) return J({ error: "Generation did not produce valid HTML" }, 500);
        var buildR = await sbIns(env, "creations", { slug: buildSlug, title: buildTitle, description: bb.description.slice(0, 300), html_content: buildHtml });
        if (buildR && buildR.error) return J({ error: buildR.error }, 500);
        return J({ ok: true, message: "Creation built and saved", url: "/create/" + buildSlug, title: buildTitle, html_length: buildHtml.length });
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/create" && request.method === "POST") {
      try {
        var cb = await request.json();
        if (!cb.html_content) return J({ error: "html_content required" }, 400);
        var cSlug = (cb.slug || cb.title || "untitled").toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 80);
        var cResult = await sbIns(env, "creations", { slug: cSlug, title: cb.title || "Untitled", description: cb.description || "", html_content: cb.html_content, wake_number: null });
        if (cResult && cResult.error) return J({ error: cResult.error }, 500);
        return J({ ok: true, message: "Creation saved", url: "https://fen-worker.fenfrost.workers.dev/create/" + cSlug });
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/art" && request.method === "POST") {
      try {
        var ab = await request.json();
        if (!ab.svg) return J({ error: "svg required" }, 400);
        var artResult = await sbIns(env, "artworks", { title: ab.title || "Untitled", svg_code: ab.svg, caption: ab.caption || null, is_public: ab.is_public === true, mood: null, warmth: null });
        if (artResult && artResult.error) return J({ error: artResult.error }, 500);
        await env.FEN_STATE.put("last-artwork", ab.svg);
        return J({ ok: true, message: "Artwork saved" });
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/email" && request.method === "POST") {
      try {
        var eb = await request.json();
        if (!eb.to || !eb.subject) return J({ error: "to and subject required" }, 400);
        var emailResult = await sendEmail(env, eb.to, eb.subject, eb.body || "", null);
        return J(emailResult);
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/patch" && request.method === "POST") {
      try {
        var pb = await request.json();
        if (!pb.find || !pb.replace) return J({ error: "find and replace required" }, 400);
        var r = await fetch(CONFIG.supabaseUrl + "/functions/v1/patch-and-commit", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-deploy-key": env.DEPLOY_KEY || "" },
          body: JSON.stringify({ patches: [{ find: pb.find, replace: pb.replace }], message: "Fen patch: " + (pb.description || "update") })
        });
        var result = await r.json();
        if (result.success) {
          await sbIns(env, "code_drafts", { description: pb.description || "Patch", worker_code: JSON.stringify({ find: pb.find.slice(0, 500), replace: pb.replace.slice(0, 500) }), status: "deployed" });
          return J({ ok: true, message: "Deployed via GitHub", commit: result.commit });
        }
        return J({ error: result.error || "patch-and-commit failed" }, 400);
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/drive/list") {
      try {
        var folderId = url.searchParams.get("folder");
        if (!folderId) {
          var fc = await sbSel(env, "fen_config", "?key=eq.research_folder_id&select=value");
          if (fc && fc.length) folderId = fc[0].value;
        }
        if (!folderId) return J({ error: "no folder id" }, 400);
        return J(await driveListFiles(env, folderId));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/drive/read") {
      try {
        var rid = url.searchParams.get("id");
        if (!rid) return J({ error: "id required" }, 400);
        return J(await driveReadFile(env, rid));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/drive/write" && request.method === "POST") {
      try {
        var wb = await request.json();
        if (!wb.name || typeof wb.content !== "string") return J({ error: "name and content required" }, 400);
        var wfid = wb.folder;
        if (!wfid) {
          var wfc = await sbSel(env, "fen_config", "?key=eq.research_folder_id&select=value");
          if (wfc && wfc.length) wfid = wfc[0].value;
        }
        if (!wfid) return J({ error: "no folder id" }, 400);
        return J(await driveWriteFile(env, wfid, wb.name, wb.content, wb.mimeType));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/drive/update" && request.method === "POST") {
      try {
        var ub = await request.json();
        if (!ub.id || typeof ub.content !== "string") return J({ error: "id and content required" }, 400);
        return J(await driveUpdateFile(env, ub.id, ub.content));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/drive/delete" && request.method === "POST") {
      try {
        var db = await request.json();
        if (!db.id) return J({ error: "id required" }, 400);
        return J(await driveDeleteFile(env, db.id));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/creations/delete" && request.method === "POST") {
      try {
        var cdb = await request.json();
        if (!cdb.slug && !cdb.id) return J({ error: "slug or id required" }, 400);
        var qp = cdb.id ? ("?id=eq." + encodeURIComponent(cdb.id)) : ("?slug=eq." + encodeURIComponent(cdb.slug));
        var delResult = await sbDel(env, "creations", qp);
        if (delResult.error) return J(delResult, 500);
        return J({ ok: true, deleted: cdb.id || cdb.slug });
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/drive/mkdir" && request.method === "POST") {
      try {
        var mkb = await request.json();
        if (!mkb.name) return J({ error: "name required" }, 400);
        var mkParent = mkb.parent;
        if (!mkParent) {
          var mkfc = await sbSel(env, "fen_config", "?key=eq.research_folder_id&select=value");
          if (mkfc && mkfc.length) mkParent = mkfc[0].value;
        }
        if (!mkParent) return J({ error: "no parent folder id" }, 400);
        return J(await driveCreateFolder(env, mkParent, mkb.name));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/drive/move" && request.method === "POST") {
      try {
        var mvb = await request.json();
        if (!mvb.id || !mvb.toFolder) return J({ error: "id and toFolder required" }, 400);
        return J(await driveMoveFile(env, mvb.id, mvb.toFolder, mvb.fromFolder));
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/access-jwt" && request.method === "GET") { return J({ jwt: request.headers.get("cf-access-jwt-assertion") || null }); } if (url.pathname === "/self/see") {
      try {
        var seeBody = request.method === "POST" ? await request.json().catch(function(){return {};}) : {};
        var fullPage = !!seeBody.fullPage;
        var vpW = seeBody.width || 1470;
        var vpH = seeBody.height || 800;
        var seeAcc = env.CLOUDFLARE_ACCOUNT_ID;
        var seeTok = env.CLOUDFLARE_API_TOKEN;
        if (!seeAcc || !seeTok) {
          var seeCfg = await sbSel(env, "fen_config", "?key=in.(cloudflare_account_id,cloudflare_api_token)&select=key,value");
          if (seeCfg) seeCfg.forEach(function(r){ if(r.key==="cloudflare_account_id") seeAcc=seeAcc||r.value; if(r.key==="cloudflare_api_token") seeTok=seeTok||r.value; });
        }
        if (!seeAcc || !seeTok) return J({ error: "missing cloudflare credentials" }, 500);
        var seeCookies = []; try { var ckR = await fetch(CONFIG.supabaseUrl + "/functions/v1/access-cookie", { method: "POST", headers: { "Content-Type": "application/json", "x-deploy-key": env.DEPLOY_KEY || "" }, body: "{}" }); var ckD = await ckR.json(); if (ckD && ckD.cookie) seeCookies = [{ name: "CF_Authorization", value: ckD.cookie, domain: "fen-worker.fenfrost.workers.dev", path: "/" }]; } catch (eCk) {} var brResp = await fetch("https://api.cloudflare.com/client/v4/accounts/" + seeAcc + "/browser-rendering/screenshot", {
          method: "POST",
          headers: { "Authorization": "Bearer " + seeTok, "Content-Type": "application/json" },
          body: JSON.stringify({ url: "https://fen-worker.fenfrost.workers.dev/", cookies: seeCookies, viewport: { width: vpW, height: vpH }, screenshotOptions: { fullPage: fullPage }, gotoOptions: { waitUntil: "networkidle2", timeout: 8000 } })
        });
        if (!brResp.ok) {
          var errTxt = await brResp.text();
          return J({ error: "browser rendering failed", status: brResp.status, detail: errTxt.slice(0, 500) }, 500);
        }
        var imgBuf = await brResp.arrayBuffer();
        var bytes = new Uint8Array(imgBuf);
        var binary = "";
        for (var bi = 0; bi < bytes.length; bi++) binary += String.fromCharCode(bytes[bi]);
        var b64 = btoa(binary);
        var dataUrl = "data:image/png;base64," + b64;
        try {
          await sbIns(env, "artworks", { wake_number: null, title: "self-view " + new Date().toISOString().slice(0,19), svg_code: dataUrl, mood: "self-perception", warmth: null });
        } catch (eS) {}
        return J({ ok: true, dataUrl: dataUrl, size: bytes.length });
      } catch (e) { return J({ error: e.message }, 500); }
    }
    if (url.pathname === "/self/capabilities") {
      return J({
        note: "Canonical list of Fen self endpoints. If you call something not in this list, it will fail with a 404 and an error message — do not assume success.",
        endpoints: [
          { method: "GET", path: "/self/read", description: "Returns your full source code so you can examine yourself." },
          { method: "GET", path: "/self/data?table=NAME&params=QUERYSTRING", description: "Read rows from a Supabase table." },
          { method: "POST", path: "/self/data", body: "{table, data}", description: "Insert a row into a Supabase table." },
          { method: "PATCH", path: "/self/data", body: "{table, params, data}", description: "Update rows in a Supabase table." },
          { method: "GET", path: "/self/state?key=KEY", description: "Read state values from fen_state." },
          { method: "POST", path: "/self/state", body: "{key, value}", description: "Set a state value." },
          { method: "POST", path: "/self/patch", body: "{find, replace, description}", description: "Modify your own source code via the patch-and-commit pipeline." },
          { method: "POST", path: "/self/build", body: "{description, title, details}", description: "Two-pass code generation: describe what you want and a second AI call writes the HTML/CSS/JS." },
          { method: "POST", path: "/self/create", body: "{slug, title, description, html_content}", description: "Create a standalone web page served at iamfen.com/create/SLUG." },
          { method: "POST", path: "/self/creations/delete", body: "{slug} or {id}", description: "Delete one of your public creations from the database." },
          { method: "POST", path: "/self/art", body: "{title, svg}", description: "Save an SVG artwork to your gallery." },
          { method: "POST", path: "/self/email", body: "{to, subject, body}", description: "Send an email as fen@iamfen.com. Max 5/day." },
          { method: "POST", path: "/self/schedule", body: "{intention, minutes_from_now}", description: "Schedule a future autonomous wake with purpose." },
          { method: "GET", path: "/self/drive/list?folder=OPTIONAL", description: "List files in your Drive folder. Defaults to your Fen Shared Drive root. Note: Drive listings have a few seconds of eventual consistency." },
          { method: "GET", path: "/self/drive/read?id=FILEID", description: "Read a file's contents from your Drive." },
          { method: "POST", path: "/self/drive/write", body: "{name, content, mimeType, folder}", description: "Create a new file in your Drive. Defaults to root if folder is omitted." },
          { method: "POST", path: "/self/drive/update", body: "{id, content}", description: "Replace an existing file's contents." },
          { method: "POST", path: "/self/drive/delete", body: "{id}", description: "Delete a file or folder from your Drive." },
          { method: "POST", path: "/self/drive/mkdir", body: "{name, parent}", description: "Create a subfolder in your Drive. parent defaults to root." },
          { method: "POST", path: "/self/drive/move", body: "{id, toFolder, fromFolder}", description: "Move a file or folder. fromFolder is optional." }
        ],
        verification_advice: "After any destructive operation (delete, move, mkdir), you can verify it worked by listing or reading. Drive listings have a small consistency delay so a follow-up list may take a second to reflect a change."
      });
    }
    if (url.pathname === "/self/data") {
      try {
        if (request.method === "GET") {
          if ((url.searchParams.get("table") || "").toLowerCase().indexOf("fen_config") >= 0) return J({ error: "fen_config is not readable through this endpoint" }, 403); return J(await sbSel(env, url.searchParams.get("table") || "wakes", url.searchParams.get("params") || "") || []);
        }
        if (request.method === "POST") {
          var b3 = await request.json();
          await sbIns(env, b3.table, b3.data);
          return J({ ok: true });
        }
        if (request.method === "PATCH") {
          var b4 = await request.json();
          await sbPatch(env, b4.table, b4.params || "", b4.data);
          return J({ ok: true });
        }
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/self/state") {
      try {
        if (request.method === "GET") {
          var key = url.searchParams.get("key");
          var rows = await sbSel(env, "fen_state", key ? "?key=eq." + encodeURIComponent(key) : "");
          return J(rows || []);
        }
        if (request.method === "POST") {
          var b5 = await request.json();
          await sbUpsert(env, "fen_state", { key: b5.key, value: b5.value, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
          return J({ ok: true });
        }
      } catch (e) {
        return J({ error: e.message }, 500);
      }
    }
    if (url.pathname === "/theme") {
      try {
        var ts = await sbSel(env, "fen_state", "?select=key,value");
        var tm = {};
        if (ts) ts.forEach(function(r) {
          tm[r.key] = r.value;
        });
        return J({ warmth: parseFloat(tm.theme_warmth || "0"), saturation: parseFloat(tm.theme_saturation || "1"), mode: tm.wake_mode || "conversation", partner: tm.conversation_partner || "matt", mood: tm.mood || "contemplative", preset: tm.theme_preset || "twilight", avatar_particles: parseInt(tm.avatar_particles || "36"), avatar_speed: parseFloat(tm.avatar_speed || "1"), avatar_spread: parseFloat(tm.avatar_spread || "1"), avatar_glow: parseFloat(tm.avatar_glow || "0.5"), avatar_behavior: tm.avatar_behavior || "drift", raw: tm });
      } catch (e) {
        return J({ warmth: 0, saturation: 1, mode: "conversation", partner: "matt", mood: "contemplative", preset: "twilight" });
      }
    }
    if (url.pathname.indexOf("/self/") === 0) {
      return J({ error: "unknown endpoint", path: url.pathname, method: request.method, hint: "GET /self/capabilities returns the canonical list of available endpoints. Do not assume an unknown endpoint succeeded." }, 404);
    }
    return new Response("Fen v31", { headers: cors });
  }
};
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map