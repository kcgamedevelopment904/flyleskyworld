import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./admin-config.js";

const $ = (id) => document.getElementById(id);
const notice = $("notice");
const BUCKET = "flyle-private";
let supabase = null;
let categories = [];
let files = [];
let currentUser = null;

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
async function refresh() { await loadCategories(); await loadFiles(); }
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
  message("已安全登入。檔案清單由私人資料庫載入。", "ok");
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
  if (supabase) await supabase.auth.signOut();
  currentUser = null; showLogin(); message("已登出。");
});
document.querySelectorAll(".tab").forEach(btn => btn.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === btn));
  document.querySelectorAll(".tab-panel").forEach(x => x.hidden = x.id !== "tab-" + btn.dataset.tab);
}));
$("search").addEventListener("input", renderFiles);
$("category-filter").addEventListener("change", renderFiles);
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
  if (!session && currentUser) { currentUser = null; showLogin(); message("登入狀態已結束。"); }
});