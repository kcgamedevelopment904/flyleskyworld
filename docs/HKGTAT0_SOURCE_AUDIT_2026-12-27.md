# HKGTAT0 / 官方香港 3D 地圖來源審核（2026-12-27）

## 結論

HKGTAT0 倉庫可作為技術分析樣本，但暫時不應把它的 FBX/JPG/PNG 直接複製或公開部署到 FLYLE。倉庫沒有 LICENSE，缺少官方產品規定的模型屬性資料；抽樣模型位置亦不在西貢別墅／市中心附近。

FLYLE 下一階段應優先研究香港地政總署的官方 3D Visualisation Map（單體化模型）及其 WGS84 API／GLTF 下載資源。這些官方資料覆蓋全港，格式和地理定位更適合網頁分區串流。不過，必須先由監護人協助閱讀及確認官方使用條款，並按要求標示來源；本文件不代表已接受條款、取得 API key 或獲准部署。

## HKGTAT0 倉庫抽樣觀察

- GitHub 倉庫： https://github.com/kcgamedevelopment904/HKGTAT0
- GitHub API 的 license 欄位為 null；倉庫沒有 README、LICENSE、COPYING、NOTICE 或模型屬性索引檔。
- 遞迴樹約 958 個項目，約 866,709 KB；BUILDING 有 161 個 FBX 模型資料夾，主要配套 JPG/PNG 貼圖。
- 官方地政總署《3D Spatial Data》說明每個模型資料夾除幾何和貼圖外，還有模型屬性文字檔（例如 .att），並描述 Model_ID、模型級別及出版日期。這個 GitHub 副本未見這些屬性檔。
- 抽查 FBX 二進位標頭可見 3ds Max / FBX SDK 2018.1、Z 軸向上、UnitScaleFactor=100，模型節點含有平移數值。這些資料可協助推斷座標，但 FBX 本身沒有明確宣告 EPSG。
- 對 161 個 BUILDING FBX 按檔名排序後抽取 6 個分散樣本，讀到的模型節點位置約在 E=836,755–837,496、N=822,316–822,678、高度約 26–82。若暫以香港 1980 Grid（EPSG:2326）解算，樣本落在約 22.340–22.343N、114.182–114.189E；這與 FLYLE 西貢海灣別墅（22.3814, 114.2705）相距約 10 km。這是有用線索，不是已核實的座標基準或全倉庫覆蓋範圍。
- 因此不可把這批樣本誤認為西貢資產，也不可只憑數值外觀就將 EPSG:2326 寫死在正式轉換器。

## 官方替代資料源

### 1. 3D Visualisation Map（Individualised models）

- 官方資料集： https://data.gov.hk/en-data/dataset/hk-landsd-openmap-3d-visualisation-map-individualised-models
- 提供幾何模型和貼圖，涵蓋 building、infrastructure、vegetation、waterbody、terrain、generic，資料集說明為全香港覆蓋。
- 資料資源列出 MAX、FBX、GLTF 及 API；Open3Dhk Download API 說明可按格式和 1:1000 地形圖圖幅編號自動下載開放資料。
- 這是目前最值得先試的有貼圖模型來源，但仍需確認 GLTF 下載的具體圖幅、屬性及授權條款。

### 2. 3D Visualisation Map API / 3D Spatial Data API

- CSDI 文件列明部分 3D Visualisation Map API 使用 Cesium 3D Tiles，空間參考系統為 WGS84；文件提供 tileset 端點形式及可免費向地政總署申請的 API key。
- 3D Spatial Data API 同樣是 WGS84 Cesium 3D Tiles，覆蓋全港，文件列出 building 和 infrastructure tileset。
- API 會受共用頻寬和公平使用政策限制；不應把 API 當作無限制 CDN，也不要在公開 GitHub repo 提交 key。若需要在客戶端呼叫，應先確認 key 的公開使用規則和配額。
- 官方條款允許在條件下免費瀏覽、下載、分發及重製，但要求清楚標示香港特區政府和網站為資料來源、承認知識產權，並包含對政府及相關機構作出彌償的責任條款。使用資料即表示接受條款，條款亦可能更新。未經監護人閱讀和確認之前，不要在 FLYLE 啟用該資料/API。

## FLYLE 建議架構

1. 保留現有 Three.js 正式地圖、投影原點、800m chunk、玩家出生點和遊戲系統。
2. 把官方資料適配器獨立成 src/official-3d-map/，不要把來源 API 和 HKGTAT0 檔案路徑混在一起。
3. 優先做西貢海灣別墅至西貢市中心小範圍試驗，只讀少量 tileset / GLTF；不下載全港 866MB 副本。
4. 若使用 GLTF 圖幅下載，先檢查模型位置、旋轉、單位、貼圖、LOD、來源聲明及每個模型屬性。
5. 若使用 Cesium 3D Tiles，另設獨立檢視測試，先確認 Three.js 端相容方案、載入/卸載、網絡請求和 iPad 記憶體；不應直接把 Cesium tileset 當作單一 GLB。
6. 必須以真實桌面和 iPad 測試成功後，才可提出正式開啟開關的 PR。

## 官方參考

- Lands Department 3D Mapping: https://www.landsd.gov.hk/en/survey-mapping/mapping/3d-mapping.html
- DATA.GOV.HK individualised models: https://data.gov.hk/en-data/dataset/hk-landsd-openmap-3d-visualisation-map-individualised-models
- CSDI 3D Visualisation Map API: https://portal.csdi.gov.hk/csdi-webpage/apidoc/3d-visualisation-map-api
- CSDI 3D Spatial Data API: https://portal.csdi.gov.hk/csdi-webpage/apidoc/3d-spatial-data-api
- CSDI non-textured models API: https://portal.csdi.gov.hk/csdi-webpage/apidoc/3d-visualisation-map-non-textured-models-api
- Open3Dhk Download API: https://3d.map.gov.hk/mapviewer/app/download-api/
