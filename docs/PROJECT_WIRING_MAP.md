# FLYLE 專案總覽、檔案職責與系統接線圖

> 文件版本：2026-12-27  
> 適用分支：main（本文件建立時的檔案結構）  
> 本文件是架構盤點，不代表所有功能已在 iPad／桌面瀏覽器實測成功。  
> **安全原則：先記錄現況；未完成依賴盤點及回歸測試前，不拆分引擎、不改遊戲行為、不搬動大型地圖資料。**

## 1. 專案總覽

FLYLE 是以 HTML、CSS、原生 ES modules、Three.js 和 JavaScript 資料檔組成的瀏覽器 3D 遊戲。GitHub Pages 以根目錄的 `index.html` 作為網頁入口。

目前要特別分清楚兩種「程式來源」：

- `hk-map-3d.js`：目前網頁實際載入的主要遊戲引擎，約 243 KB。
- `src/p1.js` 至 `src/p6.js`：六份分段引擎來源／工作分區；它們的內容與主引擎高度重疊，但目前 `hk-map-3d.js` 並沒有 import 這六份檔案。不可假設修改 `src/p*.js` 就會改到線上遊戲，也不可在沒有建立生成流程前把它們當成自動同步的模組。

## 2. 伺服器式接線圖（實際載入關係）

```mermaid
flowchart TD
  Browser[瀏覽器／iPad Safari] --> HTML[index.html<br/>畫面、HUD、CSS、載入入口]
  HTML -->|動態 import| Engine[hk-map-3d.js<br/>目前主引擎]
  Engine --> Three[Three.js 核心與 addons／CDN]
  Engine --> Data[world-map-data.js<br/>香港與全球地圖資料]
  Engine --> City[src/city-generation.js<br/>程序樓宇]
  Engine --> Foot[src/building-footprints.js<br/>建築輪廓投影]
  Engine --> Sai[src/saikung-streetscape.js<br/>西貢街景]
  Engine --> East[src/east-kowloon-plan.js<br/>東九龍優先區域]
  Engine --> Audio[audio/*<br/>音效檔案，由引擎按路徑載入]
  Engine --> Terrain[Terrarium 高程／OSM 等外部資料服務]
  Parts[src/p1.js ... src/p6.js<br/>分段來源檔] -.目前沒有被主入口直接載入.-> Engine
  Tests[tests/*.mjs] --> CI[GitHub Actions]
  CI --> Engine
  CI --> Data
```

箭頭代表目前已由程式入口／import／工作流程確認的依賴方向；虛線特別標出「分段來源檔不等於線上載入檔」。外部資料請求是否成功，仍受網絡、CORS、服務供應商及裝置環境影響。

## 3. 根目錄檔案責任

| 檔案 | 負責內容 | 主要連線／注意事項 |
|---|---|---|
| `index.html` | 網頁入口、整頁 HTML、CSS、載入畫面、HUD、手機 UI、按鈕與模組啟動入口 | 載入 `hk-map-3d.js`；包含大量 UI 樣式及結構，現時不是純粹薄入口 |
| `hk-map-3d.js` | 目前實際執行的 Three.js 遊戲引擎；包含引擎主體、初始化及跨系統協調 | import 地圖資料、程序樓宇、輪廓、西貢街景、東九龍規劃及 Three.js |
| `world-map-data.js` | 大型靜態地理資料：機場、城市、世界陸地、香港道路／巴士路線／行政區及別墅資料 | 由引擎讀取；約 4.3 MB，視為資料資產，不應隨意手改或重排 |
| `README.md` | 專案首頁說明、遊戲操作、功能摘要及文件入口 | 應與實際遊戲名稱、出生點及載入架構保持一致；現有部分文字仍有舊名稱 |
 
## 4. `src/` 程式檔責任

| 檔案 | 負責內容（依檔案標題及程式內容盤點） | 狀態／邊界 |
|---|---|---|
| `src/p1.js` | Part 1：核心工具、音效合成、渲染器、天空／天氣、地形海洋等引擎基礎 | 分段來源檔；現時不是主入口直接 import |
| `src/p2.js` | Part 2：800 米視覺分塊、真實路網／建築、AI 交通、行人 | 分段來源檔；涉及地圖串流及場景物件 |
| `src/p3.js` | Part 3：西貢別墅、玩家車輛、FLYLE 角色、獅子、拖車及機場相關物件 | 分段來源檔；標題中的別墅舊稱待統一，正式名稱為「西貢海灣別墅」 |
| `src/p4.js` | Part 4：地形網格、車輛物理、攝影機、輸入、HUD、小地圖及導航 | 分段來源檔；與駕駛及控制體驗相關，修改需回歸測試 |
| `src/p5.js` | Part 5：黃金手機、相機、相簿、商店、世界機場地圖及飛行 | 分段來源檔；涉及手機 UI 和飛行流程 |
| `src/p6.js` | Part 6：啟動、主迴圈、相機觀景窗及返回別墅 | 分段來源檔；啟動流程的關鍵責任區 |
| `src/building-footprints.js` | 把地圖建築多邊形投影成局部建築 footprint | 純計算工具；由主引擎 import |
| `src/city-generation.js` | 當地圖建築輪廓不足時，按道路位置及固定種子生成程序樓宇 | 純資料生成工具；由主引擎 import |
| `src/east-kowloon-plan.js` | 東九龍區域範圍、地標及建築優先級規劃 | 區域規劃資料／計算；由主引擎 import |
| `src/saikung-streetscape.js` | 西貢人行道路徑、地標位置及樓宇窗戶位置計算 | 西貢專用街景工具；由主引擎 import |

## 5. 地圖資料、聲音資產、文件與測試

### `audio/` — 音效資產

此資料夾放置 WAV 音效及 `sound_E50D.cfg` 聲音設定。以下分類只按檔名作初步辨識；**實際遊戲觸發位置、是否仍有引用、音量／循環設定，必須逐項對照引擎中的載入路徑及播放呼叫，不能只靠檔名斷定。**

| 檔案 | 初步用途標籤（待程式引用核實） |
|---|---|
| `2298 Octopus.wav` | 八達通／巴士相關聲音候選 |
| `5202 Reverse Warning.wav` | 倒車警告候選 |
| `7058 B_D Close.wav`, `7058 B_D Open.wav` | 巴士車門開／關候選 |
| `8038 Door Lock.wav` | 車門鎖候選 |
| `8325 Handbrake.wav`, `8325 Off Handbrake.wav`, `9101 Handbrake.wav`, `RV3327 Off Handbrake.wav` | 手掣／解除手掣候選 |
| `8355 Money.wav`, `8355 Money 2.wav` | 金錢／交易 UI 候選 |
| `8473 Door Open.wav`, `9101 Door Open.wav`, `9127 Door Close Hit.wav`, `9128 Door Close Hit.wav`, `9143 Door Close.wav` | 車門開關候選 |
| `9145 Horn Start.wav`, `9145 Horn.wav` | 車輛喇叭候選 |
| `9504 DDU Confirm.wav`, `9504 DDU Select.wav`, `9506 DDU Fail.wav`, `9523 DDU Discount.wav` | 按鍵／票務設備 UI 音效候選 |
| `9524 DCP Test.wav`, `9540 DCP Test.wav`, `95XX Telargo Sound.wav`, `RV4139 B_D Open Mix.wav`, `TH7102 B_D Buzzer.wav`, `Voith Gear Button.wav`, `Voith Gear Button N.wav` | 巴士設備／提示／控制音效候選，需核對實際用途 |
| `sound_E50D.cfg` | 音效設定／參數檔候選，格式及載入者待核實 |

### `docs/` — 專案文件

| 檔案 | 負責內容 |
|---|---|
| `docs/UPDATE_LOG.md` | 按日期記錄功能更新、合併及尚未解決事項 |
| `docs/MAP_DATA_SOURCES.md` | 地圖資料來源、授權及資料接入狀態 |
| `docs/MAP_METHOD_NOTES.md` | 公開地圖方法觀察及本專案對應設計 |
| `docs/TAIPEI_RUSH_INSPIRED_CITY_PIPELINE.md` | 城市生成／地圖品質管線的設計筆記 |
| `docs/east-kowloon-part-1.md` | 東九龍第一階段範圍及工作紀錄 |
| `docs/sai-kung-spawn-priority.md` | 西貢別墅出生點及高程／道路優先載入紀錄 |
| `docs/PROJECT_WIRING_MAP.md` | 本文件：整個專案檔案責任及系統接線圖 |

### `tests/` — 自動測試

| 檔案 | 測試責任 |
|---|---|
| `tests/smoke.mjs` | 專案整體靜態／冒煙檢查 |
| `tests/city-generation.mjs` | 程序樓宇生成規則 |
| `tests/building-footprints.mjs` | 建築輪廓投影計算 |
| `tests/east-kowloon-plan.mjs` | 東九龍區域規劃及優先級 |
| `tests/saikung-streetscape.mjs` | 西貢街景計算 |

### `.github/workflows/` — 自動化檢查

| 檔案 | 負責內容 |
|---|---|
| `.github/workflows/quality.yml` | Node.js 語法檢查、smoke、程序樓宇、footprint、西貢街景測試 |
| `.github/workflows/verify-map.yml` | 地圖引擎／東九龍規劃語法及測試 |

目前工作流程是自動化程式檢查，不能代替 iPad Safari、桌面瀏覽器、WebGL、實際網絡及遊戲操作測試。

## 6. 系統之間的「線」：責任與資料流

| 系統 | 上游輸入 | 處理／責任 | 下游輸出 |
|---|---|---|---|
| 網頁介面 | HTML、CSS、DOM 事件 | 顯示載入畫面、HUD、手機及控制介面 | 使用者輸入／DOM 元素 |
| 啟動與引擎 | DOM、Three.js、地圖資料、設定 | 建立 renderer、scene、camera、遊戲狀態並啟動主迴圈 | 可渲染場景及執行中的遊戲狀態 |
| 地理資料 | 世界／香港靜態資料、OSM／高程服務 | 座標投影、索引、路網與地形資料整理 | 道路、地形、建築及地標資料 |
| 世界串流 | 玩家位置、地理索引、chunk 範圍 | 載入／更新／卸載視覺區塊 | 場景中的道路、建築、巴士站等物件 |
| 城市建築 | 建築多邊形、道路線段、區域優先級 | footprint 投影、程序樓宇、窗戶與街道細節 | 建築網格及街景物件 |
| 玩家與交通 | 輸入、車輛狀態、地形、碰撞物件 | 駕駛物理、交通、行人、步行及碰撞 | 玩家位置／速度／動畫狀態 |
| 手機與飛行 | DOM 按鈕、玩家狀態、機場資料 | App、相機、地圖、航班及飛行狀態 | UI 更新及飛行／相機狀態 |
| 音效 | 音效檔、遊戲事件、距離及音效設定 | 播放、音量、位置及事件管理 | Web Audio 輸出 |
| 品質檢查 | 原始碼及測試檔 | GitHub Actions 執行靜態檢查與單元測試 | 通過／失敗報告 |

## 7. 已發現的整理問題（先記錄，不在本次文件提交中改動）

1. **雙份引擎來源：** `hk-map-3d.js` 與 `src/p1.js` 至 `src/p6.js` 存在重複內容；尚未看到可驗證的自動合併／生成腳本。這是高風險維護點，因為修改來源檔未必會影響實際執行版本。
2. **入口過重：** `index.html` 同時承擔頁面、樣式、遊戲 UI 和啟動邏輯；應先標示區塊，再考慮安全拆分。
3. **主引擎過重：** `hk-map-3d.js` 是 243 KB 的大檔案，雖然已有部分工具模組化，仍承擔大量系統協調與初始化。
4. **音效缺少資產登記表：** WAV 檔名有編號及縮寫，需建立「檔案 → 引擎載入位置 → 播放事件 → 音量／循環」對照表後才可整理或改名。
5. **命名不一致：** 部分 README／程式分段註解仍有舊的別墅名稱。正式名稱應統一為「西貢海灣別墅」；座標保持北緯 22.3814、東經 114.2705。
6. **測試覆蓋不完整：** 現有 CI 會執行部分語法與工具測試，但未完整覆蓋所有分段來源檔，也不是實際瀏覽器啟動測試。

## 8. 建議整理次序（不改功能的安全路線）

1. **第一層：檔案登記。** 為每個程式、資料、測試、工作流程及音效資產建立唯一責任說明。
2. **第二層：接線核對。** 逐一確認 import、DOM ID、事件、音效檔、外部資料 URL、初始化順序及全域狀態的讀寫者。
3. **第三層：建立唯一來源。** 決定 `src/p1.js`…`src/p6.js` 與 `hk-map-3d.js` 的正式關係，建立可重現的生成／檢查方式；未完成前不可任意改其中一份。
4. **第四層：模組分區。** 先畫清楚引擎介面，再按渲染、地圖串流、玩家物理、UI／手機、飛行、音效等分區逐步拆分。
5. **第五層：每次一區回歸測試。** 保留別墅座標／出生點、800 米視覺串流、駕駛、飛行、手機 HUD、存檔及音效行為；每次拆分均跑自動測試並安排真實瀏覽器測試。

## 9. 修改規則（接線標籤）

每個 JavaScript 模組在檔案頂部應標示：
- **職責（OWNER）：** 此檔案唯一主要責任。
- **輸入（IN）：** import、DOM、資料、事件或狀態來源。
- **輸出（OUT）：** export、事件、場景物件或狀態變更。
- **依賴（WIRES）：** 會呼叫／被誰呼叫。
- **不可破壞項（CONTRACT）：** 座標、資料格式、狀態或行為限制。
- **測試（TEST）：** 對應測試檔或尚缺的測試。

資料資產不在二進位檔內硬塞註解；改用同目錄的 manifest 登記用途、格式、來源、引用者及授權。所有接線圖必須標明「已核實」或「待核實」，不可把猜測畫成已接通。
