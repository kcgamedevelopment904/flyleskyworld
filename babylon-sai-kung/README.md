# FLYLE Babylon.js 西貢測試場

此資料夾是隔離的引擎評估原型，部署於 GitHub Pages 子路徑，不會替換根目錄的 Three.js 正式遊戲。

## 免費策略
- 使用 Babylon.js 官方 CDN，無需購買引擎授權。
- 不呼叫付費 API、不使用雲端 GPU。
- GitHub Pages 作靜態託管；CDN 仍需網絡連線。

## 目前原型範圍
- PBR 材質、日光與半球光、地形網格、道路、建築體量、海灣及相機控制。
- 支援滑鼠與觸控相機操作。
- 顯示 FPS 與場景物件數，提供高畫質／省電切換。

## 重要限制
- 地形及建築均為程序生成的佔位測試物件，不是真實西貢 GIS 地形或 HKGTAT0 FBX 模型。
- 座標 22.3814, 114.2705 只作為此測試場的別墅標記；場景尚未完成 WGS84 投影和真實地理定位。
- HKGTAT0 資產尚未匯入。必須先確認授權、模型座標／比例、FBX 貼圖關聯，再用免費工具轉成 glTF/GLB。
- 此原型不含正式遊戲的車輛物理、存檔、HUD、交通 AI 或重新進入流程。

## 開啟
https://kcgamedevelopment904.github.io/flyleskyworld/babylon-sai-kung/


## 模組化架構（第一階段）
- `src/app.js`：啟動流程與模組協調。
- `src/engine.js`：Babylon.js 引擎建立、裝置效能設定及 resize。
- `src/world-worker-client.js`：背景世界資料生成的 Worker 通訊，並提供不支援 Worker 時的備援。
- `workers/world.worker.js`：在背景計算地形頂點、索引及建築配置。
- `src/world.js`：把資料轉成 Babylon.js 地形、道路、建築及別墅標記。
- `src/ui.js`：畫質、視角及狀態 HUD 操作。

目前只把 Babylon.js 實驗分頁模組化；正式 Three.js 遊戲仍保持原樣。Worker 只負責計算資料，WebGL 建立及渲染仍在主執行緒。下一階段才會按測試結果逐步移植地理資料、真實地形和資產。
