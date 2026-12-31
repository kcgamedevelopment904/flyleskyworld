# 西貢官方地圖重建 — 資料來源與驗收規格

## 目的

以政府正式空間資料重建 FLYLE 西貢地圖。這個資料匯入工作先放在獨立分支，不直接覆蓋正式遊戲。正式遊戲仍使用 Three.js；西貢海灣別墅座標固定為 WGS84 **22.3814, 114.2705**。

## 地圖範圍

地圖資料以民政事務總署 2026 年公布的西貢區行政界線 Polygon 裁剪，官方 polygon bounds 為 WGS84 `west=114.2211204527, south=22.1484582588, east=114.5024689878, north=22.4662263001`。別墅至西貢市中心仍是第一個高精度遊戲測試核心區（`west=114.255, south=22.368, east=114.290, north=22.395`）；將軍澳及西貢其他地區則以 800 米分塊串流，不可把全區壓成一個高密度遊戲場景。

## 官方資料來源

### 1. 地政總署 iB1000 1:1,000 數碼地形圖

- 官方資料頁：https://data.gov.hk/en-data/dataset/hk-landsd-openmap-development-hkms-digital-b1k
- CSDI 圖幅索引服務：`https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1637223748322_25497/FeatureServer/0`
- 索引欄位包括 `SHEETNO`、`GML`、`FGDB`、`REVISIONDATE`；先用空間範圍查出相交圖幅，再下載每張圖幅的 GML/FGDB。
- 每張 GML 直接下載格式：`https://open.hkmapservice.gov.hk/OpenData/directDownload?productName=iB1000&sheetName={SHEETNO}&productFormat=GML`
- 座標系統：HK1980 Grid / EPSG:2326；高程基準：HKPD。轉換至 WGS84 後才交給遊戲座標投影。
- iB1000 GML 官方圖徵字典（2023-03 版本）已核對：`F` 柵欄、`PA` 行人路邊線（包括單車徑邊線）、`FP/FPW` 小徑、`CPA` 停車場面、`FOF` 足球場、`STA` 看台、`TEC` 網球場、`SHE/SHG` 高程點及 `CNS/CIU` 等高線。不能只匯入道路中心線；須同時處理道路邊線、行人路邊線及場地多邊形。
- 官方圖徵字典 PDF：https://www.landsd.gov.hk/doc/en/mapping/digital-map/common/feature/ib1_gml_mf.pdf
- 用途：道路／路面及行人設施幾何、建築物、地形等高線／高程點、海岸及地貌。iB1000 部分區域有 2 米等高線，需按實際圖幅檢查。

### 2. 運輸署「輔助交通設備圖（第二代）」

官方資料頁：https://data.gov.hk/en-data/dataset/hk-td-tis_16-traffic-aids-drawings-v2

這套資料按月更新，應優先使用官方圖徵，不以隨機程式線代替。以下 KML/KMZ 圖層已核實存在：

- 道路標線：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_RD_MARK_LINE.kmz`
- 標線表示線：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_RD_MARK_LINE_C.kmz`
- 標線註記：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_RD_MARK_ANNO_PT.kmz`
- 標線符號點：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_RD_MARK_SYM_PT.kmz`
- 標線符號線：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_RD_MARK_SYM_LINE.kmz`
- 行人過路線：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_CROSSING_LINE.kmz`
- 黃色方格線：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_YL_BOX_LINE.kmz`
- 欄杆線：`https://static.data.gov.hk/td/traffic-aids-drawings-v2/DTAD_RAILING_LINE.kmz`

標線顏色／類型必須依運輸署資料字典及原始圖層屬性判讀。只在實際圖徵支持的位置繪出雙黃線、雙白線、虛線、斑馬線、停車線和箭嘴，不可為了畫面好看而憑道路等級猜測。

### 3. 運輸署單車徑

- 官方圖層：https://www.td.gov.hk/datagovhk_tis/cycling-information/CYCTRACK.kmz
- 官方資料頁：https://data.gov.hk/en-data/dataset/hk-td-tis_cycling-information
- 2026-10-23 更新資料已查核。
- 西貢區包括將軍澳等不同區域；單車徑應按真實線位顯示，沒有官方路線的西貢市中心街道不可自行加造單車徑。

### 4. 警署

- 官方西貢區界線（民政事務總署，2026-12-09 更新）：https://www.had.gov.hk/psi/hong-kong-administrative-boundaries/hksar_18_district_boundary.json。以 `地區=西貢區` Polygon 作完整裁剪邊界。
- 香港警務處官方警署位置 API：`https://portal.csdi.gov.hk/server/rest/services/common/police_rcd_1639562064290_95464/FeatureServer/0`
- 西貢警署官方地址：西貢普通道 1 號（Po Tung Road）；官方資料亦確認其位置鄰近西貢鄧肇堅運動場。
- 警署位置點與 iB1000 建築物輪廓須配對，避免只在地圖上放一個錯位圖示。

### 5. 運動場

- 康文署官方 Sports Grounds JSON：https://www.lcsd.gov.hk/datagovhk/facility/facility-sg.json
- 西貢鄧肇堅運動場已核實，位於福民路 41 號；包含 400 米跑道、足球場、看台等。建築及場地輪廓以 iB1000 幾何為準。

### 6. 停車場及咪錶位

- 運輸署停車場位置資料：https://resource.data.one.gov.hk/td/carpark/basic_info_all.json
- 政府停車場名單：https://www.gpa.gov.hk/doc/psi/ds/psi-t-cp_ENG.json
- 運輸署全港咪錶泊車位 CSV：https://resource.data.one.gov.hk/td/psiparkingspaces/spaceinfo/parkingspaces.csv（截至 2026-12-29 有更新，更新頻率由每分鐘至每日）。匯入前核對字段；若只是道路／地點彙總而非每個泊位的座標，就不可偽造逐格位置。
- 運輸署道路網絡第二代資料集：https://data.gov.hk/en-data/dataset/hk-td-tis_15-road-network-v2，包含交通方向、路口轉向限制及路旁泊車等資料；須依官方檔案清單選出西貢相關圖層。
- 停車場點位與 iB1000 場地／建築輪廓對齊；資料沒有多邊形時不可假裝已知停車場範圍。

## 3D 呈現及驗收

1. 先以 iB1000 真實地物幾何整理道路及人行空間，不再以道路中線任意擴闊成道路面。
2. 使用運輸署標線圖層繪製雙黃線、雙白線、虛線、斑馬線、黃格、停車線及標線符號。
3. 使用運輸署欄杆線及 iB1000 fence/footpath/road furniture 資料建立可辨認的路旁欄杆和路緣。
4. 警署、運動場、停車場、咪錶泊車位、單車徑均須建立獨立圖層、中文名稱、來源及座標。
5. 以別墅至市中心路線逐段核對街名、交叉口、方向及轉彎連接；再擴展至西貢區其他分區。
6. 必須在桌面 Chromium 和 iPad 尺寸 WebKit 觸控測試；並驗證 800 米分塊串流、載入時間及地圖畫面。
7. 不更改正式遊戲存檔、車輛、飛行、HUD、音效、人物生成點及西貢海灣別墅座標。

## 目前狀態

2026-12-29 首次自動下載：CSDI iB1000 圖幅索引已成功回傳與西貢範圍相交的圖幅清單；下載第一張 GML 時，GitHub Runner 對 `open.hkmapservice.gov.hk` 及 `www.hkmapservice.gov.hk` 的 TLS 憑證驗證均失敗。已加入官方 HTTPS 主機別名安全重試（不關閉憑證檢查）、端點診斷及失敗報告保存。後續下載器會繼續抓取其他獨立政府圖層，即使 iB1000 幾何暫時受阻，也保留其餘資料和錯誤報告。尚未取得及解壓任何 iB1000 GML，因此地形／道路面幾何匯入仍未開始。

這是已核實來源的匯入規格，不代表已完成下載或已進入正式版。官方 GML/KMZ 原始檔仍須由網路可用的建置環境下載、裁剪、轉換及逐層驗證；完成驗證前不會宣稱資料已匯入或把未測試的地圖推到正式版。

資料來源署名至少保留：Lands Department, HKSAR; Transport Department, HKSAR; Leisure and Cultural Services Department, HKSAR; Hong Kong Police Force, HKSAR; DATA.GOV.HK / CSDI Portal.
