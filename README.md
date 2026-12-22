# 動畫清單（公開版）

靜態網站，資料在 `data.json`，只公開名稱、日期、集數、圖片、網路評分、完結狀態。
不含私人觀看狀態、個人評分與備註。

## 更新資料
從 Google 試算表「所有動畫」三個分頁（單季 未看／單季／多季）讀 A:J，
只取 B 名稱、C 日期、D 集數、F 圖片連結、I 網評、J 完結，寫回 `data.json` 後 push。

## AdSense
1. 申請通過後，把官方 script 貼到 `index.html` head 註解標示處。
2. 把 `.ad-slot` placeholder 換成廣告單元 `<ins class="adsbygoogle">`。
3. 更新 `ads.txt` 的發布商 ID。

個人化：Google 登入（Firebase Auth），個人清單存 Firestore `users/{uid}/items`，規則見 firestore.rules，設定步驟見 SETUP.md。
