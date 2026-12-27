# HKGTAT0 → FLYLE 資產整合管線

## 已建立的程式架構
- `assets/hkgtat0/manifest.json`：資產登記表；目前刻意保持空白及未啟用。
- `src/hkgtat0-streamer.js`：Three.js GLTFLoader、授權閘門、分區載入、卸載取消及錯誤隔離。
- `src/workers/hkgtat0-chunk.worker.js`：背景按 800m chunk 篩選資產。
- `hk-map-3d.js`：在既有 chunk 建立／卸載生命週期掛接管線。沒有已核准資產時不會新增模型。

## HKGTAT0 初步審核結果
- 公開 GitHub repo：`kcgamedevelopment904/HKGTAT0`
- 目前沒有 GitHub License（API 的 `license` 欄位為 null）。
- 約 958 個檔案，主要為 FBX 與 JPG/PNG；整個 repo 約 866,709 KB。
- 分類包含 BUILDING、INFRASTRUCTURE、TERRAIN(TB)、VEGETATION(TB)、WATERBODY、GENERIC。
- 目前檔案名稱及資料夾不足以證明每個模型的 WGS84 座標、比例、旋轉、垂直基準或實際覆蓋範圍。
- 所以不能直接把整個 repo 複製進網站，也不能把 FBX 當作瀏覽器可直接串流的 GLB。

## 資產啟用規則
每個資產必須先：
1. 確認授權及可否修改、轉檔、公開分發。
2. 用免費 Blender 轉成 GLB，壓縮/縮小貼圖並檢查模型。
3. 核實 WGS84 緯度經度、地面高度、比例、旋轉及座標基準。
4. 將經核對的資料加入 manifest，並設定 `license.status: "verified"`。
5. 將 manifest 的 `status` 設為 `ready`。

資產欄位例子：
`{ "id":"building-sample-001", "category":"building", "glb":"./assets/hkgtat0/building-sample-001.glb", "lat":22.38, "lon":114.27, "yOffset":0, "scale":1, "rotationY":0, "license":{"status":"verified","source":"..."} }`

## 安全及效能
- 不下載或載入整個 866MB repo。
- 不從 GitHub 預覽頁直接讀取 FBX。
- Worker 只做資料篩選；WebGL/Three.js 建模仍在主執行緒。
- 每個 chunk 卸載時以 AbortController 中止尚未完成的 GLB 網絡下載；GLB 必須內嵌貼圖和 buffer，避免外部子資源無法一併取消。既有 Three.js 地圖和遊戲系統保持原樣。
- 目前 manifest 為空，沒有任何 HKGTAT0 模型會進入正式遊戲。


## 最新來源審核
進一步的 FBX 抽樣、座標風險及香港地政總署官方免費 3D 資料/API 替代方案見 [HKGTAT0_SOURCE_AUDIT_2026-12-27.md](./HKGTAT0_SOURCE_AUDIT_2026-12-27.md)。