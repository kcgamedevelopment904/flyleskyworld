# 西貢市中心 3.0.fbx 地理配準審核

日期：2026-12-31  
目標：把用戶提供的 `3.0.fbx` 與地政總署 iB1000 官方圖層配準，供 FLYLE Three.js 場景使用。  
狀態：**未達正式啟用條件；場景載入已接入 Three.js 分塊生命週期，但保持 georeference gate 關閉。**

## 模型座標與限制

- FBX 為 Blender 5.2.1 匯出的 Binary FBX，Y-up，未帶 WGS84/EPSG/CRS 定義。
- 模型節點經 FBX 轉換後，局部平面座標以米級呈現；此處報告使用 `(east, north)`，Three.js 的水平 Z 軸方向相反。
- `SK_Landmark_TinHau_Temple` 的局部中心約 `(-142.0, 56.0)`。
- `SK_SaiKung_Public_Piers_and_Canopies` 是包含多組分離網格的複合物件，整個物件的包圍盒中心不能直接當成其中任何一個碼頭的中心。
- FBX 的 75 個 PNG 貼圖路徑是原作者電腦的暫存 Windows 路徑；圖片未嵌入 FBX。原貼圖尚未提供到 repo，故 PBR 外觀尚不能還原。
- 海岸／山體等大範圍 FBX mesh 不會取代現有地形和海面。

## 官方控制候選點

來源：repo 內 Lands Department iB1000 1:1,000 GeoJSON，使用 Polygon 幾何中心。

| 控制候選 | 官方圖層識別 | WGS84 |
|---|---|---|
| 天后廟建築輪廓中心 | building-footprints `BUILDINGID=1109511065` | 114.2707637376, 22.3810296371 |
| 公共碼頭面候選 A | transport-polygons `TRANSPORTPOLYGONID=1109469121`，JPW | 114.2753632237, 22.3815240737 |
| 公共碼頭面候選 B | transport-polygons `TRANSPORTPOLYGONID=1810010007`，JPW | 114.2751023126, 22.3824565437 |

碼頭網格是複合物件內分離的 canopy/pier 群組；上述 A/B 對應屬候選，不是已完成的實地控制點認證。不能只因名稱相似，就認定局部 mesh 的中心等於官方碼頭面中心。

## 數值檢查

使用暫定局部控制點：
- 天后廟：`(-142.0, 56.0)`
- 碼頭 mesh 群組 A：`(84.5, -45.0)`
- 碼頭 mesh 群組 B：`(68.0, 61.0)`

三點相似變換最小二乘初步結果：
- 比例：`1.9412`
- 平面旋轉：`24.0158°`
- EN 平移：`(319.43 m, 25.97 m)`
- 三點殘差：約 `26.81 m / 52.50 m / 61.98 m`
- RMS：約 **49.39 m**

再只用兩個碼頭候選點配準，比例約 `0.9995`、旋轉約 `5.66°`，但預測天后廟位置會偏離官方天后廟控制約 **272.9 m**。這表示目前候選對應點之間互相矛盾，不能用一個可靠剛性相似變換同時滿足。

因此本次結果不能宣稱已完成地理配準；約 49.39 m 的 RMS 也遠大於街道級整合採用的 3 m 驗收門檻。需要重新辨認碼頭 mesh 對應的實際官方子結構／實測控制點，或取得 FBX 原始 GIS 匯出時的座標原點與旋轉資訊。

## Three.js 整合範圍

- `hk-map-3d.js` 已匯入並建立 `createSaiKungTownFbxRegion`，接入現有 `updateChunks()` 分塊生命週期。
- `window.FLYLE_DEBUG.saiKungTownFbx` 提供狀態檢查。
- `SAI_KUNG_TOWN_FBX_REGISTRATION.approved=false`；目前不自動載入 FBX。
- `replaceBaseChunks=false`；現有底圖道路、樓宇、地形均不會被覆蓋。
- 載入器會檢查西貢海灣別墅仍存在、可見，並檢查 spawn X/Z 未變。
- 載入器只負責視覺 mesh，不建立未校驗碰撞體。
- 資產 `assets/sai-kung-town/3.0.fbx` 及 75 張 PNG 尚未存在於 GitHub 分支；加入正式 assets 前須上載原始二進位檔與貼圖。

## 別墅保護條件

保留西貢海灣別墅原位置 WGS84 `22.3814, 114.2705`，不移動、不隱藏、不取代，保留 driveway、spawn、車輛、存檔、飛行、HUD、音效與控制。

## 驗收及部署

- CI：語法、註冊門檻、場景接線、別墅保護、桌面 Chromium 及 iPad WebKit 模擬測試。
- iPad WebKit 模擬測試不等於真正 iPad Safari 實機測試。
- 真實 iPad Safari 必須由實體 iPad 開啟部署網址驗證；助理無法遠端操作實體 iPad。
- 在配準 RMS 降至 3 m 內、模型及貼圖已上載、桌面與實機測試通過前，不應把 `approved` 改成 true、不應隱藏既有底圖、不應合併部署。
