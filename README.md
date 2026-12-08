# 糖原監視器

手機優先的單人網頁。用飲食和運動紀錄，估算肝糖、上半身肌糖、下半身肌糖還剩多少。介面是繁體中文，時間一律用台北時間（Asia/Taipei，UTC+8，沒有日光節約）。

模擬在瀏覽器裡重算，沒有背景排程。每次打開首頁，從最早一筆紀錄走到現在。

## 本地執行

```bash
npm install
npm run dev
```

開發時若沒有 `DATABASE_URL`，資料會寫進 `.data/glyco.json`（已在 `.gitignore`）。第一次進來的密碼是 `1106`，登入後可以在設定裡改。

```bash
npm run build
npm start
```

部署到 Vercel 時，框架選 Next.js 即可。正式環境請設定下面的環境變數；Vercel 的檔案系統不能當資料庫用。

## 環境變數

| 變數 | 必填 | 說明 |
| --- | --- | --- |
| `DATABASE_URL` | 正式環境要 | Neon Postgres 的 **pooled** 連線字串（主機名稱裡通常有 `-pooler`）。第一次有人打到 API 時，會自動建立 `glyco_` 開頭的資料表。沒有這個變數時，改用本機 `.data/glyco.json`。 |
| `MEAL_API_KEY` | 助手 API 要 | `/api/meals` 的 Bearer 權杖。沒設定時，Bearer 一律失敗；網站本身仍可用密碼登入。 |

同一個 Neon 資料庫可以跟別的應用共用。這個應用只會建立、讀寫這些表：

- `glyco_settings`：體重、骨骼肌、分配比例、係數、密碼雜湊、是否在紀錄顯示基礎消耗
- `glyco_meals`：飲食
- `glyco_exercises`：糖原用的運動（重訓組數、NEAT、有氧）
- `glyco_sessions`：登入工作階段（只存權杖的雜湊）
- `glyco_lift_bars` / `glyco_lift_plates`：訓練詳細記錄用的空槓、槓片
- `glyco_lift_exercises`：動作清單（名稱、上／下／全身、重量或其他、是否常用）。既有動作補上常用標記時一律先設成常用。
- `glyco_lift_days` / `glyco_lift_entries` / `glyco_lift_sets`：每天的訓練、當次做的動作、每一組的強度文字、單位、次數、次數單位（`下`、`秒` 或 `分`，預設 `下`）和詳細記錄。`glyco_lift_meta` 只記預設清單有沒有種過。

密碼用 scrypt 加鹽。登入後是 HttpOnly cookie `glyco_session`，30 天。改密碼會清掉所有工作階段。

## 頁面

- `/` 兩個水位球（肝糖、肌糖）、一句建議、記錄飲食、記錄運動、可編輯可刪除的紀錄。
- `/train` 力量訓練。日期預設台北今天，可以改成過去的日子。下拉選單只列常用動作，最後可以就地新增；新動作先不進常用，要在卡片上點星才會出現。每一組是強度、次數。重量類可切 kg／lbs，也可開詳細記錄把空槓和單邊槓片的總重填進強度。按下記錄才寫入選到的那天。改一筆紀錄時也可以把日期改到另一天，不能是未來。
- `/history` 近 7 天和 28 天的訓練天數、容量和部位組數。訓練日可以展開；動作清單列出全部動作，可以改常用、改名稱部位類型，或連同歷史一起刪除。點開動作後，重量類有每次容量曲線。
- `/login` 單一組共用密碼。
- `/settings` 體重、骨骼肌量、上下半身肌糖比例（預設 40% / 60%）、是否在紀錄顯示基礎消耗（預設開）、空槓與槓片、改密碼，以及收合的「進階」係數。動作改在歷史的動作清單。

底下有四個分頁：糖原、訓練、歷史、設定。登入頁沒有。

紀錄還不夠時，球裡顯示「資料不足」。條件是：最早一筆要比現在早超過 24 小時，而且在那一筆**之後**至少還有 2 餐。起始水位是肝糖 70%、兩邊肌糖 100%。肝糖上限 90 g；肌糖上限是骨骼肌公斤數 × 15 g，再照比例分成上下半身。球上的肌糖是兩邊加總。

預設體重 70 kg、骨骼肌 30 kg。還沒按過儲存時，首頁會提醒你去改。

## 模擬怎麼走

全部在 `lib/sim.ts`，純函式，不寫回資料庫。

1. 把係數和預設值合併，算出三個池子的上限。
2. 從最早一筆開始，肝糖 `startLiver`、兩邊肌糖 `startMuscle`。若那一刻正好有重訓，先扣。
3. 之後每 5 分鐘一步（進階裡的步長）。若這一步中間有重訓，會在那個時間點切開，先積分到當下，再扣肌糖，再繼續。
4. 一步裡面的連續變化：
   - 每一餐只有一扇吸收窗。熱量是蛋白質、碳水各 4 kcal/g，脂肪 9 kcal/g。時數是 2 + 熱量 / 250；熱量大於 0 且脂肪熱量佔比 ≥ 35% 再加 1 小時，最後夾在 2 到 8 小時。窗裡的碳水守恆，依序分配：
     - 肝：這一步吸收進來的碳水先拿 20% 進肝。肝每小時最多收 7 g，也不超過肝的空位。蛋白質不另計成肝糖。
     - 燒：靜態消耗是體重 × 1.2 kcal/kg/h（不含運動），換成克是再除以 4。多餐同時消化時這筆只算一次，按各餐扣掉進肝之後剩下的碳水比例分。每一餐先燒的比例是自己的碳水熱量佔比（碳水 × 4 ÷ 這餐熱量），夾在 0.3 到 0.8。這一輪還不能超過該餐剩下碳水的 60%，其餘先留給肌肉。肌肉吃不下時，再用同一筆消耗裡還沒用到的比例補燒，最多補到 100%。有氧和重訓另外扣，不放進這筆。舊的固定 70% 比例不再使用。
     - 肌：再剩下的進肌肉。休息時每小時最多收體重 × 0.5 g；重訓後 48 小時，或有氧超過 30 分鐘之後的 24 小時，改成體重 × 1.2 g。NEAT 不打開這個窗口。同時不超過肌肉空位，空位照上下半身還差多少分。
     - 還有剩就把燒碳水比例往上加，最多到 100%（多燒的上限是同一套每小時消耗乘上剩下的比例）。最後仍剩下的記成轉脂。餐列上大於 0 才顯示「轉脂 Xg」，每日加總不另外做一張表。吸收窗完全結束後，紀錄裡多一列「消化結算」，用肝、肌、燒掉、轉脂四顆色塊顯示整餐結果。這列是算出來的，不另存。
   - 脂肪本身不進糖原，只影響吸收窗。
   - 肝的空腹消耗每個 5 分鐘步用該步開始時的肝糖，留下 `(1 - 0.055) ^ 步長小時`。大約每小時扣掉當下的 5.5%，越低扣得越少，不會變負。體重不影響這項。消化時依這一步所有餐的吸收速率縮放：碳水 g/h，加上蛋白質 g/h 的 0.5 倍。達到 5 g/h 就完全暫停，跟以前一樣；黑咖啡加油脂這種沒有碳水也沒有蛋白質的餐，消化時仍照全額扣。肌肉休息時不掉。
   - NEAT：肝每小時 −1 g，照時長攤開。
   - 其他有氧照 Zone，肝／肌（g/h）：Zone 1 為 1/0、Zone 2 為 8/11、Zone 3 為 17/36、Zone 4 為 20/61、Zone 5 為 22/79。肌肉的消耗照上下半身比例分。任何池子都不會低於 0。
5. 重訓在當下記錄的時間點，對該池現有肌糖打折：力竭是 `組數 × 6% + 6%`，否則 `組數 × 3%`。0 組就是 0，即使勾了力竭。單池單次最多掉 50%。全身動作由你自己記在下半身。

建議句依序只顯示第一條符合的：重訓後 48 小時，或有氧超過 30 分鐘後的 24 小時內，且肌糖 < 80%、肝糖 < 30%、肝糖 30–50%、肝糖和肌糖都 > 90%、否則水位正常。進階裡可以改這些門檻和係數。係數改完會用新數字把整段歷史重算一遍。舊存檔的休息進肝比例如果是上一版自動改成的 0.3，讀取時會改回 0.2；其他數值保留。舊的進肌比例欄位不再使用。

## 餐點 API

給助手用。標頭：

```
Authorization: Bearer <MEAL_API_KEY>
Content-Type: application/json
```

網站登入後的 cookie 也可以打同一組網址；若請求帶了 `Authorization`，就只認 Bearer，不會再退回 cookie。

時間用 ISO 8601。可以帶時區，例如台北中午：`2026-12-01T12:30:00+08:00`。省略 `time` 就是伺服器的現在。不能登記未來（允許約 2 分鐘的時鐘誤差）。回應裡的 `time` 是 UTC。

### 新增

```bash
curl -s -X POST "$BASE/api/meals" \
  -H "Authorization: Bearer $MEAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"protein":30,"fat":12,"carbs":80,"time":"2026-12-01T12:30:00+08:00","note":"午餐"}'
```

`201`：

```json
{
  "id": "8f1c2c4e-1b2a-4e3d-9a10-6b7c8d9e0f11",
  "protein": 30,
  "fat": 12,
  "carbs": 80,
  "time": "2026-12-01T04:30:00.000Z",
  "note": "午餐"
}
```

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `protein` `fat` `carbs` | number | 公克，0 到 5000 |
| `time` | string，可省略 | ISO 8601 |
| `note` | string，可省略 | 最多 500 字，空白會存成 `null` |

### 列出

沒有 `since` 就是全部，新的在前。`since` 含那個時間點。

```bash
curl -s "$BASE/api/meals?since=2026-12-01T00:00:00%2B08:00" \
  -H "Authorization: Bearer $MEAL_API_KEY"
```

`200`：`{ "meals": [ /* 與上面同一種物件 */ ] }`

### 刪除

```bash
curl -s -X DELETE "$BASE/api/meals/MEAL_ID" \
  -H "Authorization: Bearer $MEAL_API_KEY"
```

`200`：`{ "ok": true }`。找不到是 `404`。

### 修改

跟新增同一組欄位，但 `time` 必填。網站上的「編輯」用這個。

```bash
curl -s -X PATCH "$BASE/api/meals/MEAL_ID" \
  -H "Authorization: Bearer $MEAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"protein":28,"fat":12,"carbs":75,"time":"2026-12-01T12:30:00+08:00","note":"午餐"}'
```

### 錯誤

一律是 JSON：`{ "error": "<code>", "detail": "<繁體中文說明>" }`

| HTTP | `error` | 何時 |
| --- | --- | --- |
| 400 | `invalid_body` | JSON 或欄位不對 |
| 400 | `future_time` | 時間在未來 |
| 401 | `unauthorized` | 沒有或錯誤的 Bearer；cookie 路徑則是未登入 |
| 404 | `not_found` | 沒有這筆 id |
| 500 | `server_error` | 資料庫或伺服器錯誤 |

運動紀錄沒有 Bearer API，只有登入後的網站會打 `/api/exercises`。

## 訓練 API

給助手用，授權和餐點 API 相同：環境變數 `MEAL_API_KEY`，標頭 `Authorization: Bearer <MEAL_API_KEY>`。沒有另設一把鑰匙。請求若帶了 `Authorization`，就只認這把 Bearer；沒帶時，已登入的網站 cookie 也可以。

日期是 `YYYY-MM-DD`，不能寫未來。重量類沒寫 `unit` 時當作 `kg`。沒寫 `repsUnit` 時當作 `下`。`5號` 這種不是純數字的強度會存下來，但不計入 `volumeKg`。次數單位是 `秒` 或 `分` 的組也不計入 `volumeKg`，仍然算一組。

### 新增一筆或一批

`POST /api/training/log`

一筆是物件，補舊資料可以傳陣列。動作名稱要和清單完全一致。清單裡沒有、而且 `part` 和 `type` 都有給，才會新建動作；否則 `400`，`detail` 會列出現有動作名稱。

```bash
curl -s -X POST "$BASE/api/training/log" \
  -H "Authorization: Bearer $MEAL_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"date":"2026-12-06","exercise":"深蹲","sets":[{"strength":"60","unit":"kg","reps":5},{"strength":"5號","unit":"kg","reps":8}]}'
```

`201`：

```json
{ "ids": ["8f1c2c4e-1b2a-4e3d-9a10-6b7c8d9e0f11"] }
```

一批時 `ids` 的順序和請求相同。其中一筆不對，整批都不寫。

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `date` | string | `YYYY-MM-DD` |
| `exercise` | string | 動作名稱 |
| `sets` | array | 至少一組，最多 30 組 |
| `sets[].strength` | string | 任意文字，最多 80 字 |
| `sets[].unit` | `"kg"`、`"lbs"` 或 `null` | 重量類可省略，省略當作 `kg`。其他類要是 `null` |
| `sets[].reps` | number 或 `null` | 0 到 999 的整數，可省略 |
| `sets[].repsUnit` | `"下"`、`"秒"` 或 `"分"`，可省略 | 省略當作 `下`。其他值是 `400`。`分` 給其他類用，點一下單位會在下、秒、分之間循環 |
| `part` | `"上半身"`、`"下半身"`、`"全身"`，可省略 | 只有動作不存在時，要和 `type` 一起給 |
| `type` | `"重量"`、`"其他"`，可省略 | 同上 |

### 讀一段日期

`from`、`to` 都必填，含首尾。只回有紀錄的日子，舊的在前。

```bash
curl -s "$BASE/api/training/log?from=2026-12-01&to=2026-12-07" \
  -H "Authorization: Bearer $MEAL_API_KEY"
```

`200`：

```json
{
  "days": [
    {
      "date": "2026-12-06",
      "entries": [
        {
          "id": "8f1c2c4e-1b2a-4e3d-9a10-6b7c8d9e0f11",
          "exercise": "深蹲",
          "part": "下半身",
          "type": "重量",
          "sets": [
            { "strength": "60", "unit": "kg", "reps": 5, "repsUnit": "下" },
            { "strength": "5號", "unit": "kg", "reps": 8, "repsUnit": "下" }
          ],
          "volumeKg": 300
        }
      ]
    }
  ]
}
```

`volumeKg` 是這一筆裡重量類、次數單位為 `下`、而且強度是純數字的組：公斤 × 次數。`lbs` 先乘 0.45359237。`秒`、`分`、非數字強度、其他類都是 0。讀取時每一組都帶 `repsUnit`，存過的 `分` 會原樣回來。

### 動作清單

```bash
curl -s "$BASE/api/training/log/exercises" \
  -H "Authorization: Bearer $MEAL_API_KEY"
```

`200`：`{ "exercises": [ { "name": "深蹲", "part": "下半身", "type": "重量" } ] }`

### 刪除一筆

```bash
curl -s -X DELETE "$BASE/api/training/log/ENTRY_ID" \
  -H "Authorization: Bearer $MEAL_API_KEY"
```

`200`：`{ "ok": true }`。找不到是 `404`。

### 錯誤

跟餐點 API 同一種 JSON。訓練這裡會看到的是 `invalid_body`、`unauthorized`、`not_found`、`server_error`。未來的日期走 `invalid_body`，說明是不能記錄未來的日期。

## 圖示

`app/icon.svg` 與 `app/apple-icon.png` 的錶盤圖形來自 [Lucide](https://lucide.dev) 的 `gauge`（ISC）。

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```
