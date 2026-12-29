import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./admin-config.js";

const $ = (id) => document.getElementById(id);
const notice = $("notice");
const BUCKET = "flyle-private";
let supabase = null;
let categories = [];
let files = [];
let versionCategories = [];
let versions = [];
let currentUser = null;
let versionRealtimeChannel = null;

function message(text, type = "") {
  notice.textContent = text;
  notice.className = "notice" + (type ? " " + type : "");
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function showLogin() { $("login-view").hidden = false; $("app-view").hidden = true; }
function showApp() { $("login-view").hidden = true; $("app-view").hidden = false; $("account-label").textContent = currentUser?.email || ""; }
function formatSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / 1048576).toFixed(1) + " MB";
}
function requireConfig() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    message("尚未連接 Supabase 專案。需要填入公開 Project URL 和 publishable/anon key；不要提供任何密碼或 Service Role Key。", "error");
    $("login-view").hidden = true;
    return false;
  }
  try { new URL(SUPABASE_URL); } catch { message("Supabase Project URL 格式不正確。", "error"); return false; }
  return true;
}
async function isAdmin(userId) {
  const { data, error } = await supabase.from("flyle_admin_profiles").select("role").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data?.role === "admin";
}
async function loadCategories() {
  const { data, error } = await supabase.from("flyle_file_categories").select("id,name").order("name");
  if (error) throw error;
  categories = data || [];
  const options = categories.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join("");
  $("category-filter").innerHTML = '<option value="">所有分類</option>' + options;
  $("upload-category").innerHTML = '<option value="">選擇分類</option>' + options;
  $("category-list").innerHTML = categories.map(c => `<div class="category-row"><span>${escapeHtml(c.name)}</span><span class="muted small">已啟用</span></div>`).join("") || '<p class="muted">目前沒有分類。</p>';
}
async function loadFiles() {
  const { data, error } = await supabase.from("flyle_game_files").select("id,name,object_path,size_bytes,mime_type,created_at,category_id,flyle_file_categories(name)").order("created_at",{ascending:false});
  if (error) throw error;
  files = data || [];
  renderFiles();
}
function renderFiles() {
  const q = $("search").value.trim().toLocaleLowerCase();
  const categoryId = $("category-filter").value;
  const shown = files.filter(f => (!categoryId || f.category_id === categoryId) && f.name.toLocaleLowerCase().includes(q));
  $("file-list").innerHTML = shown.map(f => `<div class="file-row"><div class="file-info"><div class="file-name">${escapeHtml(f.name)}</div><div class="file-meta">${escapeHtml(f.flyle_file_categories?.name || "未分類")} · ${formatSize(f.size_bytes || 0)} · ${new Date(f.created_at).toLocaleString()}</div></div><div class="row-actions"><button data-download="${escapeHtml(f.id)}">下載</button><button class="danger" data-delete="${escapeHtml(f.id)}">刪除</button></div></div>`).join("") || '<p class="muted">找不到符合條件的檔案。</p>';
}

function safeExternalUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch { return ""; }
}
const versionStatusLabels = {
  deployed: "已部署", merged: "已合併", open: "開啟中／未合併",
  closed_unmerged: "已關閉未合併", prototype: "原型", research: "研究資料"
};
const versionScopeLabels = {
  production: "正式遊戲", prototype: "獨立原型", infrastructure: "基礎設施",
  documentation: "文件", database: "資料庫", research: "研究"
};
async function loadVersionCategories() {
  const { data, error } = await supabase.from("flyle_version_categories")
    .select("id,category_key,name,sort_order").order("sort_order");
  if (error) throw error;
  versionCategories = data || [];
  const options = versionCategories.map(c =>
    `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join("");
  $("version-category-filter").innerHTML = '<option value="">所有版本分類</option>' + options;
  $("version-category").innerHTML = '<option value="">選擇分類</option>' + options;
}
async function loadVersions() {
  const { data, error } = await supabase.from("flyle_versions")
    .select("id,version_key,title,status,runtime_scope,summary,notes,github_repo,pr_number,pr_url,commit_sha,deployment_url,source_url,verified,is_current,release_date,sort_order,created_at,flyle_version_categories(name)")
    .order("sort_order", {ascending:false});
  if (error) throw error;
  versions = data || [];
  renderVersions();
}
function renderVersions() {
  if (!$("version-list")) return;
  const q = $("version-search").value.trim().toLocaleLowerCase();
  const categoryId = $("version-category-filter").value;
  const status = $("version-status-filter").value;
  const shown = versions.filter(v =>
    (!categoryId || versionCategories.find(c => c.name === v.flyle_version_categories?.name)?.id === categoryId) &&
    (!status || v.status === status) &&
    [v.version_key,v.title,v.summary,v.notes,String(v.pr_number || "")].join(" ").toLocaleLowerCase().includes(q)
  ).sort((a,b) => Number(b.is_current) - Number(a.is_current) || (b.sort_order || 0) - (a.sort_order || 0));
  const deployed = versions.filter(v => v.status === "deployed").length;
  const merged = versions.filter(v => v.status === "merged").length;
  const open = versions.filter(v => v.status === "open").length;
  $("version-stats").innerHTML = [
    ["版本總數", versions.length], ["已部署", deployed], ["已合併", merged], ["未合併／開啟中", open]
  ].map(([label,count]) => `<div class="version-stat"><small>${label}</small><b>${count}</b></div>`).join("");
  $("version-list").innerHTML = shown.map(v => {
    const category = v.flyle_version_categories?.name || "未分類";
    const statusLabel = versionStatusLabels[v.status] || v.status;
    const scopeLabel = versionScopeLabels[v.runtime_scope] || v.runtime_scope;
    const links = [];
    const prUrl = safeExternalUrl(v.pr_url);
    const deployUrl = safeExternalUrl(v.deployment_url);
    const sourceUrl = safeExternalUrl(v.source_url);
    if (prUrl) links.push(`<a href="${escapeHtml(prUrl)}" target="_blank" rel="noopener noreferrer">GitHub PR #${escapeHtml(v.pr_number || "")}</a>`);
    if (deployUrl) links.push(`<a href="${escapeHtml(deployUrl)}" target="_blank" rel="noopener noreferrer">查看部署</a>`);
    if (sourceUrl) links.push(`<a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noopener noreferrer">資料來源</a>`);
    if (v.commit_sha && /^[a-f0-9]{7,64}$/i.test(v.commit_sha)) {
      const repoName = String(v.github_repo || "kcgamedevelopment904/flyleskyworld");
      const commitUrl = safeExternalUrl(`https://github.com/${repoName}/commit/${v.commit_sha}`);
      if (commitUrl) links.push(`<a href="${escapeHtml(commitUrl)}" target="_blank" rel="noopener noreferrer">Commit ${escapeHtml(v.commit_sha.slice(0,8))}</a>`);
    }
    const dateLabel = v.release_date ? new Date(v.release_date + "T00:00:00").toLocaleDateString() : "未發布";
    return `<article class="version-card">
      <div class="version-card-head"><div><div class="version-key">${escapeHtml(v.version_key)}</div><h3>${escapeHtml(v.title)} ${v.is_current ? '<span class="current-mark">目前正式版本</span>' : ""}</h3></div><span class="version-status status-${escapeHtml(v.status)}">${escapeHtml(statusLabel)}</span></div>
      <div class="version-meta">${escapeHtml(category)} · ${escapeHtml(scopeLabel)} · ${escapeHtml(dateLabel)} ${v.verified ? "· 已完成指定驗證" : ""}</div>
      <p>${escapeHtml(v.summary)}</p>
      ${v.notes ? `<p class="version-notes">${escapeHtml(v.notes)}</p>` : ""}
      ${links.length ? `<div class="version-links">${links.join("")}</div>` : ""}
    </article>`;
  }).join("") || '<p class="muted">找不到符合條件的版本紀錄。</p>';
}
async function subscribeVersionUpdates() {
  if (!supabase) return;
  if (versionRealtimeChannel) await supabase.removeChannel(versionRealtimeChannel);
  versionRealtimeChannel = supabase.channel("flyle-version-catalog")
    .on("postgres_changes", {event:"*",schema:"public",table:"flyle_versions"}, () => {
      loadVersions().catch(err => message("版本即時更新失敗：" + err.message, "error"));
    })
    .on("postgres_changes", {event:"*",schema:"public",table:"flyle_version_categories"}, async () => {
      try { await loadVersionCategories(); await loadVersions(); }
      catch (err) { message("版本分類同步失敗：" + err.message, "error"); }
    })
    .subscribe();
}

async function refresh() {
  await Promise.all([loadCategories(), loadFiles(), loadVersionCategories(), loadVersions()]);
}
async function startSession(session) {
  currentUser = session.user;
  if (!await isAdmin(currentUser.id)) {
    await supabase.auth.signOut();
    currentUser = null;
    showLogin();
    message("此帳戶尚未獲管理員授權。請由專案擁有人在資料庫授予管理員角色。", "error");
    return;
  }
  showApp();
  await refresh();
  await subscribeVersionUpdates();
  message("已安全登入。檔案及版本紀錄由 Supabase 私人資料庫載入，並已啟用即時同步。", "ok");
}
if (requireConfig()) {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: true }
  });
  $("login-view").hidden = false;
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) message("無法讀取登入狀態：" + error.message, "error");
  else if (session) { try { await startSession(session); } catch (e) { message("載入管理資料失敗：" + e.message, "error"); } }
}
$("login-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!supabase) return;
  const button = e.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email: $("email").value.trim(), password: $("password").value });
    if (error) throw error;
    await startSession(data.session);
  } catch (err) { message("登入失敗：" + err.message, "error"); }
  finally { button.disabled = false; $("password").value = ""; }
});
$("logout").addEventListener("click", async () => {
  if (versionRealtimeChannel && supabase) {
    await supabase.removeChannel(versionRealtimeChannel);
    versionRealtimeChannel = null;
  }
  if (supabase) await supabase.auth.signOut();
  currentUser = null; showLogin(); message("已登出。");
});
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === btn));
  document.querySelectorAll(".tab-panel").forEach(x => x.hidden = x.id !== "tab-" + btn.dataset.tab);
}));
$("search").addEventListener("input", renderFiles);
$("category-filter").addEventListener("change", renderFiles);
$("version-search").addEventListener("input", renderVersions);
$("version-category-filter").addEventListener("change", renderVersions);
$("version-status-filter").addEventListener("change", renderVersions);
$("version-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!supabase || !currentUser) return;
  const versionKey = $("version-key").value.trim();
  const title = $("version-title").value.trim();
  const categoryId = $("version-category").value;
  const summary = $("version-summary").value.trim();
  const prUrl = $("version-pr-url").value.trim();
  const commitSha = $("version-commit").value.trim();
  if (!/^[A-Za-z0-9._-]{2,80}$/.test(versionKey)) {
    message("版本識別碼只可使用英文字母、數字、點、底線及連字號。", "error"); return;
  }
  if (prUrl && !safeExternalUrl(prUrl)) { message("GitHub PR 連結格式不正確。", "error"); return; }
  if (commitSha && !/^[a-f0-9]{7,64}$/i.test(commitSha)) { message("Commit SHA 格式不正確。", "error"); return; }
  const form = e.currentTarget;
  const button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const { error } = await supabase.from("flyle_versions").insert({
      version_key: versionKey, title, category_id: categoryId,
      status: $("version-status").value, runtime_scope: $("version-scope").value,
      summary, pr_url: prUrl || null, commit_sha: commitSha || null,
      created_by: currentUser.id, release_date: new Date().toISOString().slice(0,10)
    });
    if (error) throw error;
    form.reset();
    await loadVersions();
    message("版本紀錄已儲存至 Supabase，其他已登入的管理頁面會即時同步。", "ok");
  } catch (err) { message("新增版本紀錄失敗：" + err.message, "error"); }
  finally { button.disabled = false; }
});
$("category-form").addEventListener("submit", async e => {
  e.preventDefault();
  const name = $("new-category").value.trim();
  if (!name || !supabase) return;
  try {
    const { error } = await supabase.from("flyle_file_categories").insert({name});
    if (error) throw error;
    $("new-category").value = "";
    await loadCategories();
    message("分類已新增。", "ok");
  } catch (err) { message("新增分類失敗：" + err.message, "error"); }
});
$("upload-form").addEventListener("submit", async e => {
  e.preventDefault();
  const file = $("file-input").files[0], categoryId = $("upload-category").value;
  if (!file || !categoryId || !currentUser) return;
  const button = e.currentTarget.querySelector("button");
  button.disabled = true;
  const safeName = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(-120) || "file";
  const objectPath = currentUser.id + "/" + crypto.randomUUID() + "-" + safeName;
  try {
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(objectPath, file, { upsert:false, contentType:file.type || "application/octet-stream" });
    if (uploadError) throw uploadError;
    const { error: rowError } = await supabase.from("flyle_game_files").insert({name:file.name,object_path:objectPath,size_bytes:file.size,mime_type:file.type || null,category_id:categoryId});
    if (rowError) {
      await supabase.storage.from(BUCKET).remove([objectPath]);
      throw rowError;
    }
    $("file-input").value = "";
    await loadFiles();
    message("檔案已安全上載至私人儲存空間。", "ok");
  } catch (err) { message("上載失敗：" + err.message, "error"); }
  finally { button.disabled = false; }
});
$("file-list").addEventListener("click", async e => {
  const downloadId = e.target.dataset.download, deleteId = e.target.dataset.delete;
  const file = files.find(f => f.id === (downloadId || deleteId));
  if (!file || !supabase) return;
  if (downloadId) {
    try {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(file.object_path, 60);
      if (error) throw error;
      const a = document.createElement("a"); a.href = data.signedUrl; a.download = file.name; a.rel = "noopener"; a.click();
      message("已建立 60 秒有效的私人下載連結。", "ok");
    } catch (err) { message("下載失敗：" + err.message, "error"); }
  } else if (deleteId && confirm("確定刪除「" + file.name + "」？此操作不能復原。")) {
    try {
      const { error: storageError } = await supabase.storage.from(BUCKET).remove([file.object_path]);
      if (storageError) throw storageError;
      const { error: rowError } = await supabase.from("flyle_game_files").delete().eq("id", file.id);
      if (rowError) throw rowError;
      await loadFiles(); message("檔案已刪除。", "ok");
    } catch (err) { message("刪除失敗：" + err.message, "error"); }
  }
});
if (supabase) supabase.auth.onAuthStateChange(async (_event, session) => {
  if (!session && currentUser) {
    if (versionRealtimeChannel) {
      await supabase.removeChannel(versionRealtimeChannel);
      versionRealtimeChannel = null;
    }
    currentUser = null; showLogin(); message("登入狀態已結束。");
  }
});