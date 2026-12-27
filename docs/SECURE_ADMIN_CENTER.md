# FLYLE 安全管理中心

## 已建立的內容
- `admin.html`：獨立管理入口，不影響遊戲主頁。
- `admin.js`：Supabase Auth 登入、管理員角色檢查、分類、私人檔案上載／下載／刪除。
- `admin-config.js`：只預留公開 Project URL 與 publishable/anon key 欄位。
- `supabase/admin-schema.sql`：分類、檔案索引、管理員角色、RLS 與私人 Storage Bucket 政策。

## 尚未完成的連接
目前此 GitHub 工作流程沒有可直接操作 Supabase 專案設定的連接器，因此本分支不會假裝已連接資料庫，也沒有部署或測試真實登入。必須先由專案擁有人在 Supabase 專案中執行 SQL，再把 Project URL 和 publishable/anon key 設定到 `admin-config.js`。

公開 anon／publishable key 可供前端使用，但它本身不提供管理權限；資料庫 RLS 和 Storage Policies 才是權限邊界。絕不可把 `service_role` key、資料庫密碼或任何使用者密碼放入 GitHub。

## 初始化步驟（由家長／監護人或專案擁有人操作）
1. 在 Supabase 專案 SQL Editor 執行 `supabase/admin-schema.sql`。
2. 在 Supabase Auth 建立或邀請可信任的管理員帳戶；此網站不提供公開註冊。
3. 在 SQL Editor 將該帳戶的 Auth User UUID 加入 `flyle_admin_profiles` 並設為 `admin`（SQL 範例已放在 schema 檔案末尾）。
4. 將專案 Project URL 和 publishable/anon key 填入 `admin-config.js`。
5. 合併本分支後，入口為 `/admin.html`。

## 權限設計
- 管理員身份必須同時通過 Supabase Auth 和資料庫角色檢查。
- 檔案 Bucket 設為 private；下載使用短效 signed URL。
- 分類及檔案資料表啟用 RLS；所有寫入只允許 admin。
- 網站不提供帳戶註冊或管理員自我升權。
- 登入 session 不持久化於 localStorage。

## 注意
這是待接上 Supabase 專案設定的實作分支，不代表 Supabase 已配置、已部署或已通過真實環境測試。GitHub Pages 是靜態託管；公開設定只能包含 Supabase 的公開 URL/key。