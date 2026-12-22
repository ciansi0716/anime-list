# 上線需要站長做的事

## 1. GitHub repo（約 1 分鐘）
Muse 的 GitHub App 權限不能建立新 repo。請到 https://github.com/new
建立公開 repo `anime-list`（不要勾 README），建好後通知 Muse 推送，
再到 repo Settings → Pages → Branch 選 `main` / root 啟用。
網址會是 https://ciansi0716.github.io/anime-list/

## 2. Firebase 新專案（約 5 分鐘，免費 Spark 方案）
不要用私人版的專案，避免規則與資料混在一起。
1. https://console.firebase.google.com 建立新專案（例如 anime-list-public）
2. Authentication → 開始使用 → 啟用 Google 登入
3. Firestore Database → 建立資料庫（正式版模式，區域選 asia-east1）
4. Firestore → 規則：貼上本 repo 的 `firestore.rules` 並發布
5. 專案設定 → 新增網頁應用程式 → 複製 firebaseConfig 給 Muse 填入 `firebase-config.js`
6. Authentication → 設定 → 已授權網域：加入 `ciansi0716.github.io`

## 3. AdSense（網站上線後）
用自己的 Google 帳號申請，填網站網址；身分與地址驗證需本人完成。
通過後 Muse 把廣告 script、廣告單元與 ads.txt 發布商 ID 補上。

## 成本控制
- 共用目錄 3,140 部是靜態 data.json，瀏覽不讀 Firestore，零成本。
- 個人清單才讀寫 Firestore：登入時讀一次自己的清單並快取，
  新增/編輯/刪除各 1 次寫入。免費額度每天讀 5 萬、寫 2 萬，
  以每人清單 500 部估算，每天約可支撐 100 位活躍使用者；
  超過後 Blaze 計費每 10 萬次讀取約 NT$1，廣告收入可覆蓋。
