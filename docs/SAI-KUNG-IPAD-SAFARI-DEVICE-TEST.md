# FLYLE iPad Safari 實機驗收步驟

這個測試必須在實體 iPad 的 Safari 執行；桌面 Chromium、Playwright WebKit 或其他模擬器均不能代替。

## 測試網址

部署此分支後開啟：

`https://kcgamedevelopment904.github.io/flyleskyworld/tests/sai-kung-ipad-safari-check.html`

此檢查頁會在 iframe 中開啟正式 FLYLE 遊戲，並顯示裝置及遊戲即時診斷。

## 實機操作

1. 在 iPad 使用 Apple Safari 開啟測試網址；不要用桌面瀏覽器或其他瀏覽器代替。
2. 等待遊戲載入，在遊戲畫面按「點擊進入香港」。
3. 按檢查頁中的「重新檢查」，確認 iPadOS、Safari、觸控模式、WebGL 和別墅可見狀態。
4. 按「5 秒觸控測試」；檢查頁會縮成小條，請在這 5 秒內用遊戲左側搖桿及右側油門／煞車令車輛移動。
5. 再按「實機檢查」展開面板，按「複製診斷報告」，把結果貼回 GitHub PR #40 或交回開發對話。

## 驗收條件

- 裝置偵測符合 iPadOS + Safari，且有多點觸控。
- `G.ready=true`、`G.started=true`、`G.touch=true`。
- WebGL drawing context 有效且未遺失。
- `villaGroup` 存在及可見；出生點 X/Z 不變。
- FBX 配準未批准時，`saiKungTownFbx.phase=blocked-georeference`，不會隱藏原有地圖。
- 5 秒真實觸控測試能偵測車輛位置或速度改變。

若任一項未通過，先保存診斷資料，不要合併／部署為已完成的 FBX 場景。
