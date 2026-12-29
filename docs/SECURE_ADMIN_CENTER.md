# FLYLE 安全管理中心

## 已完成的連接
- `admin.html`：獨立管理登入入口，不影響遊戲主頁。
- `admin.js`：Supabase Auth 密碼登入、管理員角色檢查、分類及私人檔案管理。
- `admin-config.js`：已填入此 Supabase 專案的公開 Project URL 和 publishable key（不是秘密金鑰）。
- Supabase 資料庫：已建立管理員角色表、檔案分類表、檔案索引表。
- 安全政策：資料表已啟用 RLS；匿名角色沒有這些資料表的權限；管理權限由非公開 `private.is_flyle_admin()` 函式檢查。
- Storage：已建立 `flyle-private` 私人 Bucket，並設置管理員政策。
- 預設檔案分類：已建立 8 個。

## 尚待完成：建立第一個管理員帳戶
目前資料庫尚未有管理員帳戶（`flyle_admin_profiles` 為 0 筆），因此任何人目前都不能登入管理中心。網站刻意不提供公開註冊，也不會把密碼或管理員帳戶寫進 GitHub。

請由家長／監護人或 Supabase 專案擁有人完成以下步驟：
1. 開啟 [Supabase Auth Users](https://supabase.com/dashboard/project/galtsumaqxxlybmvfzlv/auth/users)。
2. 在 Authentication 的 Users 頁面，建立或邀請可信任的管理員帳戶，並由帳戶持有人自行設定密碼。
3. 複製該使用者的 Auth User UUID。
4. 在 SQL Editor 執行以下 SQL，將 `AUTH_USER_UUID` 換成剛才的 UUID：
   ```sql
   insert into public.flyle_admin_profiles(user_id, role)
   values ('AUTH_USER_UUID', 'admin')
   on conflict (user_id) do update set role = 'admin';
   ```
5. 開啟 [FLYLE 管理中心](https://kcgamedevelopment904.github.io/flyleskyworld/admin.html)，使用該帳戶登入。

不要把電郵密碼、資料庫密碼、Service Role Key 或其他秘密貼到聊天或提交到 GitHub。未成年使用者請由家長／監護人協助建立及管理帳戶。

## 權限設計
- 必須同時通過 Supabase Auth 登入和資料庫管理員角色檢查。
- 私人 Bucket 不公開；下載使用短效 signed URL。
- 分類及檔案資料表啟用 RLS；所有寫入只允許 admin。
- 管理員角色不能由網站自行註冊或自行提升。
- 前端只使用可公開的 publishable key；不使用 service_role key。
- 登入 session 不持久化於 localStorage。

## 驗證紀錄
- 已核實資料表存在且 RLS 啟用。
- 已核實 8 個預設分類存在。
- 已核實私人 Bucket 存在且設定為 private。
- 已核實匿名角色對三張管理資料表的直接權限為 0。
- 已核實管理員資料表目前沒有帳戶；尚未能完成真實登入測試，必須先完成上述首個管理員帳戶設定。


## 版本紀錄資料庫
- `flyle_version_categories`：版本分類。
- `flyle_versions`：版本／PR／原型／研究資料紀錄；不把大型 FBX、貼圖或二進位檔直接塞進 PostgreSQL。
- 版本表與分類表均啟用 RLS，僅通過 `private.is_flyle_admin()` 的管理員可讀寫；匿名角色沒有存取權。
- 兩張表已加入 `supabase_realtime` publication；管理中心登入後訂閱資料變更，版本卡片會即時刷新。
- 管理中心「版本紀錄」分頁可搜尋、分類篩選、狀態篩選及新增紀錄。
- 歷史 PR #1–#32 按照 GitHub 實際狀態入庫；已合併不代表每個原型都成為正式遊戲功能。PR #9、#18、#30、#31 仍標示為開啟中。
- HKGTAT0 作為獨立模型資料來源／研究存檔記錄，不表示所有資產已核實座標或導入正式地圖。
