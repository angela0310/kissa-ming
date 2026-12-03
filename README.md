# 喫茶 明：日式喫茶店網頁（taste skill 版）

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html` | 網頁本體（店家介紹、菜單、營業資訊、預約／外帶表單） |
| `reserve.js` | 表單的程式：**後端網址、外帶菜單、營業時段都在這裡改** |
| `assets/` | 版面樣式、動畫和照片，整個資料夾都要一起上傳 |
| `credits.html` | 照片授權來源頁（頁尾連結會連到這裡） |
| `favicon.svg`、`share.jpg` | 分頁小圖示、分享到 LINE／FB 時的預覽圖 |
| `Code.gs` | Google Apps Script 後端，和上一版相同，**不要**上傳到 GitHub |

## 先看畫面

這版的檔案會互相引用，直接雙擊 `index.html` 有些效果可能不會出現。建議在資料夾裡開終端機執行：

```bash
python3 -m http.server
```

再用瀏覽器打開 `http://localhost:8000`。在還沒設定後端前，送出表單會顯示「示範模式」，資料不會寄出。

## 連上 Google 日曆

後端的設定步驟和上一版一樣（建立 Google 試算表 → 擴充功能 → Apps Script → 貼上 `Code.gs` → 部署成網頁應用程式）。
拿到網址後，打開 `reserve.js`，填進最上面這一行：

```js
const SCRIPT_URL = "https://script.google.com/macros/s/xxxxx/exec";
```

## 上傳到 GitHub Pages

把 `Code.gs` 以外的所有檔案和資料夾上傳到 repository 的根目錄，然後到 Settings → Pages 啟用即可。

## 正式上線前一定要改的地方

1. **照片**：`assets/img/` 裡的 4 張是暫代用的授權照片（來自 Wikimedia Commons），拍的是別家店的烘豆機和咖啡機。請換成店家自己的照片，建議拍：
   - 從門口看進去的店內（放在最上面的大圖）
   - 烘豆或剛烘好的豆子
   - 吧台、虹吸壺或手沖的過程
   - 一杯咖啡或布丁的特寫

   換照片最簡單的方法是用同樣的檔名、同樣的長寬比例覆蓋。如果照片全部換成店家自己的，記得把 `index.html` 頁尾的照片來源連結刪掉。
2. **菜單價格、營業時間、座位數**：都是範例。要同時改兩個地方：`index.html`（畫面上顯示的菜單）和 `reserve.js` 的 `MENU`（外帶品項與價格）。
3. **地址**：`index.html` 的「範例路」和地圖連結。
4. **時段與公休日**：在 `reserve.js` 的 `SLOTS`、`CLOSED_WEEKDAY`。
