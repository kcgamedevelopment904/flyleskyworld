# 香港地圖資料來源查核

查核日期：2026-12-27。這份筆記記錄官方網頁中實際可確認的資料描述與授權入口；不代表這些資料層已全部接入本網頁遊戲。

## 香港地政總署 Open Data（Geospatial）

來源：https://www.landsd.gov.hk/en/spatial-data/open-data.html

- 地政總署表示 3D Digital Map 自 2025 年 3 月起覆蓋香港全境，並可透過 CSDI Portal 搜尋「3D Map」瀏覽和下載。
- 3D Spatial Data（Series 3D-BIT00）描述為全港的 3D 建築、基建與地形模型資料。
- Digital Terrain Model（DTM）描述為 5 米網格、精度約 ±5 米；說明特別指出其中可能包含高架道路及橋樑等非地面資訊。
- 3D Pedestrian Network 由地政總署和運輸署的道路及道路家具資料衍生，包含街道名稱及無障礙相關欄位。

## CSDI 3D Spatial Data API

來源：https://portal.csdi.gov.hk/csdi-webpage/apidoc/3d-spatial-data-api

- 官方 API 以 WGS84 提供 Cesium 3D Tiles，支援 `building` 與 `infrastructure` tileset；香港全境覆蓋。
- 文件所列 URL 格式需要 `key` 參數。不要把文件中的示例 key 當成遊戲可長期共用的正式憑證；若之後接入，應取得適合該專案的授權方式並避免在公開原始碼中放入私人 key。
- 文件條款允許免費瀏覽、下載、分發及重製，條件包括清楚標示政府及網站為資料來源，以及承認政府與相關機構的知識產權。

## DATA.GOV.HK iB1000

來源：https://data.gov.hk/en-data/dataset/hk-landsd-openmap-development-hkms-digital-b1k

- 官方頁描述 iB1000 包含地址、建築、水文、土地覆蓋、地點、地貌、交通及公用設施資料，格式列有 FGDB、DWG、DGN、GML 和 GeoTIFF。
- 該頁的動態資源列表在本次擷取結果中未顯示可直接下載項目；不能據此推斷資料不可下載，實際下載需由 CSDI Portal 資源頁確認。

## Copernicus DEM

來源：https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM

- GLO-30 為全球 30 米解析度的 Digital Surface Model（DSM），表示建築、基建及植被等地表反射物，不等同已移除建物／植被的裸地 DTM。
- 官方頁指出 GLO-30/GLO-90 可在免費授權條件下使用；公開分發需遵從指定來源標示。官方來源文字為：`© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved`。

## 和本網頁版目前地圖管線的關係

目前恢復的 `flyleskyworld` Three.js 原始碼仍使用 OpenStreetMap 離線資料／Overpass 即時資料及 AWS Terrain Tiles（Terrarium），程序地形作為備援。上述官方 HKSAR／Copernicus 資料描述用於確認未來可接入的資料層與署名要求；除非另行接上對應資料檔或 API，不能把它們表述成目前實際驅動所有遊戲圖層的資料。公開《上車風雲》頁面的技術觀察另記於 `MAP_METHOD_NOTES.md`。
