import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("admin.html", "utf8");
const js = readFileSync("admin.js", "utf8");
const schema = readFileSync("supabase/admin-schema.sql", "utf8");
const docs = readFileSync("docs/SECURE_ADMIN_CENTER.md", "utf8");

assert.match(html, /data-tab="versions"/, "admin navigation exposes version history");
assert.match(html, /id="tab-versions"/, "version history panel exists");
assert.match(html, /id="version-search"/, "version search control exists");
assert.match(html, /id="version-category-filter"/, "category filter exists");
assert.match(html, /id="version-status-filter"/, "status filter exists");
assert.match(html, /id="version-form"/, "admin can create new version records");

assert.match(js, /from\("flyle_versions"\)/, "admin loads version rows from Supabase");
assert.match(js, /from\("flyle_version_categories"\)/, "admin loads database categories");
assert.match(js, /postgres_changes/, "admin listens for live database updates");
assert.match(js, /await isAdmin\(currentUser\.id\)/, "admin authorization check remains in place");
assert.match(js, /created_by: currentUser\.id/, "new version records retain the authenticated creator");

assert.match(schema, /create table if not exists public\.flyle_version_categories/, "version category schema exists");
assert.match(schema, /create table if not exists public\.flyle_versions/, "version table schema exists");
assert.match(schema, /alter table public\.flyle_versions enable row level security/, "RLS is enabled for versions");
assert.match(schema, /private\.is_flyle_admin\(\)/, "version writes are restricted to admins");
assert.match(schema, /revoke all on public\.flyle_versions from anon/, "anonymous access is revoked");
assert.match(docs, /版本紀錄資料庫/, "version catalog is documented");

console.log("FLYLE version catalogue static checks passed.");
