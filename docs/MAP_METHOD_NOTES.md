# 《上車風雲》公開版地圖方法觀察

參考頁：https://3dprop.app/hk/?quality=high

查核日期：2026-12-27。以下是對公開 HTML 與其載入的雜湊 JavaScript 模組之觀察，不是該產品的原始碼或資料授權。

## 公開前端可觀察到的資料流程

- 頁面載入獨立 ES 模組與 Web Workers，包括 `mapworker`、`decode.worker`、`field.worker`、`signs.worker`、`strip.worker` 等。
- 地圖由預處理資料與工作執行緒分層處理，而非只用少量手工道路線段。
- `mapworker` 請求 `hud-map.json.gz`、`hud-transit.json.gz`、`hud-shade.webp` 和 `hud-map-1988.json.gz` 等資料。
- 建築輪廓使用 `hud-houses/{tileX}_{tileZ}.json.gz` 分塊載入。觀察到建築資料格網約為 2,000 map units，計算方式涉及 `tileX * 2000 - 800000` 與 `800000 - tileZ * 2000`。
- 這些是經編譯的公開資源，沒有確認到對應 source map 或可複製程式碼；因此本專案只採用可泛化的格網瓦片、分層資料與背景解碼設計，不複製其 bundle 或受限的預處理資產。

## 本網頁版的對應實作

- 道路、建築、水域、綠地及巴士站使用 2 公里格網對齊的來源請求與 IndexedDB 瓦片快取。
- 場景仍用 800 米視覺分塊串流，控制每次建模範圍與記憶體量；每個載入中的視覺分塊向其 2 公里來源瓦片映射。
- 3D 建築使用資料提供的多邊形 footprint 垂直擠出；道路網與地形使用本專案的 OpenStreetMap／AWS Terrarium 資料流程及程序備援。
- 參考版資料中 `hud-map.json.gz` 等端點不代表可直接在本遊戲使用；不得將其等同 DATA.GOV.HK 或 HKSAR 政府可下載資料。
