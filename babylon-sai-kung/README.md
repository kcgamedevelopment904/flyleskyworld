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
