# 西貢官方 3D 地圖測試

## 目標

獨立檢視香港地政總署 3D Visualisation Map（Tile-based models），測試 FLYLE 的西貢海灣別墅至西貢市中心方向短路段。此頁不修改正式 Three.js 世界，也不把 Cesium 3D Tiles 當作 GLB。

## 官方資料

- 來源：香港特別行政區政府地政總署 3D Visualisation Map。
- 服務格式：Cesium 3D Tiles；API 文件列明 WGS84 空間參考系統。
- Tileset：`https://data.map.gov.hk/api/3d-data/3dtiles/f2/tileset.json?key=[key]`
- 3D tile 模型由傾斜航拍影像製成網格模型，覆蓋全港；資料集說明可用於空間顯示、查詢和分析，但不能抽取所有單體模型。
- CesiumJS：1.148.1（官方下載頁列出的 2026-12-02 版本），透過 CDN 載入；不使用 Cesium ion token 或付費雲服務。

## 使用前必須完成

1. 由家長／監護人先閱讀 CSDI API 文件及官方使用條款。
2. 由家長／監護人向地政總署申請 API key（官方文件列出免費申請聯絡方式：3dmap@landsd.gov.hk）。
3. 不要把 API key 寫入 GitHub、程式碼、網址分享、聊天或截圖。測試頁只在記憶體暫存使用者輸入的 key，成功後會清空輸入框，不使用 localStorage/sessionStorage。
4. API 請求會把 key 放在官方文件指定的 URL query string 中；這是 API 本身的方式。不要在公共裝置上輸入私人 key，或把含 key 的網絡請求網址複製分享。

## 測試範圍

- 別墅位置：22.381400, 114.270509。
- 路線檢查點沿用正式遊戲已核實的西貢 DEM 路線，終點為西貢市中心方向。
- 別墅位置：22.381400, 114.270509；西貢市中心參考點：22.381470, 114.272460（約 200 米直線距離）。
- 初始鏡頭、別墅鏡頭、市中心鏡頭均圍繞約 300 米遊戲路線及市中心參考點。
- 鏡頭最大縮放距離受限制；移出研究區太遠會返回概覽。
- Cesium 依鏡頭視野及 LOD 請求 3D Tiles，並非先下載全香港全部資料。快取預算按裝置模式設定：流暢模式桌面約 112 MB、觸控裝置約 72 MB；細節模式提高上限。

## 主要功能

- CesiumJS 獨立頁面，無 Three.js 正式地圖耦合。
- 以官方 f2 3D Tiles endpoint 載入官方資料。
- 路線標記、研究範圍框、三個鏡頭預設；路線和範圍線直接分類／貼合 3D Tiles 表面。
- 連接後嘗試從官方 3D Tiles 取樣別墅及市中心地面高度，再把標記貼到模型表面；裝置不支援時清楚顯示回退提示。
- 流暢／細節選項，調整 maximumScreenSpaceError 與快取記憶體預算。
- FPS、載入 tile 次數、待處理 tile、估算 GPU 記憶體診斷；連續渲染上限為 30 FPS，便於電腦與 iPad 在相同上限下比較，亦避免無限制追求最高幀率。
- 卸載資料按鈕，可停止顯示及清除該 tileset 快取。
- 持續顯示政府資料來源標示。

## 真機測試

### 電腦
- 使用 Chrome 或 Edge 最新版。
- API key 由監護人確認後輸入。
- 檢查 3D 模型能否顯示、旋轉、縮放、鏡頭預設和卸載重載。
- 連續移動鏡頭兩分鐘，記錄 FPS、tile load 次數及是否凍結。

### iPad
- 使用 iPadOS Safari 最新版。
- 先選流暢模式。
- 確認觸控旋轉和雙指縮放正常。
- 連續檢視兩分鐘，檢查是否有分頁重載、WebGL context lost 或 Safari 關閉。
- 卸載再載入，觀察記憶體是否回落。
- 實測前不可將「CI 通過」當成 iPad 已驗證。

## 尚未完成的事

- 尚未取得 Lands Department API key，因此目前程式不會自行載入官方 tileset。
- 尚未在真實電腦/iPad 瀏覽器運行此頁；測試表由使用者在裝置完成。
- 目前官方 tile-based mesh 不能抽取個別 building 模型。日後若要把單體建築整合到 FLYLE，需另審 individualised-model GLTF 的座標、屬性及官方條款。
- API 文件標示 WGS84；資料集 metadata 同時列出 EPSG:2326。此測試依 API 文件的 WGS84 服務端點與 Cesium 相機經緯度使用，不自行重新投影原始 tile。

## 參考

- CSDI 3D Visualisation Map API：https://portal.csdi.gov.hk/csdi-webpage/apidoc/3d-visualisation-map-api
- CSDI Tile-based models metadata：https://portal.csdi.gov.hk/csdi-webpage/metadata/landsd_rcd_1671677054006_62261/html
- DATA.GOV.HK individualised models：https://data.gov.hk/en-data/dataset/hk-landsd-openmap-3d-visualisation-map-individualised-models
- Open3Dhk Download API：https://3d.map.gov.hk/mapviewer/app/download-api/
- CesiumJS downloads：https://cesium.com/downloads/


## 自動瀏覽器測試結果（2026-12-28）

GitHub Actions run #52297929968 已成功通過：

- 桌面 Chromium（1440 × 1000）：Cesium Viewer 建立成功、WebGL canvas 數量為 1；鏡頭預設、畫質切換及監護人確認閘門均通過。
- iPad Pro 11 尺寸的 WebKit 觸控模擬（834 × 1194、DPR 2）：Viewer 及 WebGL canvas 建立成功；viewport/page width 均為 834，沒有橫向溢出，Viewer 尺寸為 788 × 650；觸控鏡頭及畫質控制通過。
- 兩種測試均確認未提供 API key 時，向地政總署 3D Tiles endpoint 的請求數量為 0。

重要限制：

- 這是 GitHub Actions 上的桌面 Chromium 和 iPad 尺寸 WebKit 觸控模擬，不是實體電腦或實體 iPadOS Safari 的測試。
- 沒有 API key，因此本輪只驗證 CesiumJS Viewer、WebGL canvas、介面及安全閘門；沒有載入地政總署官方 tileset，不能視為已驗證西貢真實模型、地面貼合、官方資料載入速度或真機 FPS。
- 實體裝置測試仍需在測試頁部署後，分別以電腦瀏覽器和 iPad Safari 開啟；載入官方模型前須先由監護人確認官方條款並取得 API key。
- GitHub Actions 測試截圖 artifact：`official-sai-kung-browser-test`，workflow run #52297929968。
