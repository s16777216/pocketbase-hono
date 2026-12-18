# PocketBase + Hono 後端架構範本

以 **PocketBase 作為唯一對外公開入口**，**Hono（Node.js）隱藏於內網**的輕量後端範本。

## 系統架構

```mermaid
flowchart LR
    FE["前端應用 (Web / App)"]

    subgraph PB["PocketBase（唯一對外公開入口 :8090）"]
        PB_CORE["原生 API：OAuth2 / CRUD / Realtime / 縮圖"]
        PB_PROXY["pb_hooks/proxy.pb.js (/api/custom/{path...})"]
        PB_DB["SQLite (WAL) + 檔案儲存"]
    end

    subgraph HONO["Hono 服務（內網隔離 :3000）"]
        HONO_GUARD["密鑰驗證 (X-Webhook-Secret) + requireAuth (X-User-Id)"]
        HONO_APP["Zod DTO 驗證 + 手動 DI Services + Hono RPC (AppType)"]
    end

    EXT["外部服務 (金流 / 寄信 / AI / OAuth2)"]

    FE -->|"80% 原生操作"| PB_CORE
    FE -->|"20% 自訂功能 (/api/custom/*)"| PB_PROXY
    PB_CORE --> PB_DB
    PB_CORE -->|"OAuth2 授權"| EXT

    PB_PROXY -->|"$http.send (X-User-Id / X-Request-Id / 密鑰)"| HONO_GUARD
    HONO_GUARD --> HONO_APP
    HONO_APP -->|"Superuser SDK 寫入"| PB_DB
    HONO_APP -->|"呼叫第三方 SDK"| EXT
```

## 核心套件與技術選型

| 層級 | 套件 / 工具 | 用途 |
| :--- | :--- | :--- |
| **公開入口 / BaaS** | **PocketBase** (`0.40.6`) | SQLite (WAL)、Admin UI、OAuth2、檔案縮圖、Realtime、API Rules 與 `pb_migrations` |
| **內網 API 框架** | **Hono** + `@hono/node-server` | 輕量高速的 Node.js 路由層，並透過匯出 `AppType` 支援前端 Hono RPC（`hc`） |
| **輸入驗證（DTO）** | **Zod** + `@hono/zod-validator` | 執行期請求驗證，同時提供 Hono RPC 端對端型別推導 |
| **資料庫 SDK** | **pocketbase** (JS SDK) | 內網 Hono 以 Superuser 身分寫入受保護資料表（已關閉 `autoCancellation`） |
| **開發與測試** | **TypeScript**、`tsx`、`Vitest` | 嚴格型別檢查、免編譯即時熱重載（自動載入 `.env`）、單元/路由/E2E 測試 |

## 開發設計理念

1. **80/20 職責分工，前端只連 PocketBase**
   - 單純的 CRUD、OAuth2 登入、Realtime 訂閱與圖片縮圖直接交給 PocketBase 原生處理，不重寫重複的 Controller。
   - 需要完整 Node.js / npm 生態系的功能（金流、寄信、AI SDK、複雜商業邏輯）才經由 `pb_hooks/proxy.pb.js` 的萬用轉接層 `/api/custom/{path...}` 轉送至內網 Hono。
   - 身分驗證採「PocketBase 原生解析 `e.auth` 並傳送 `X-User-Id`、Hono 統一控管各路由權限」模式，兼顧彈性與零額外驗 Token 請求。
2. **手動 DI（Composition Root）與 SOLID**
   - 不引入 Decorator 或重量級 DI 容器，透過 `src/ports/` 定義精簡介面（`Logger`、`Mailer`、`OrderRepo`），在 `src/container.ts` 集中組裝依賴。
   - 商業邏輯（`src/services/`）完全不直接依賴 PocketBase 或第三方套件，單元測試只需傳入 Mock 物件即可毫秒級執行；日後要將 `console` Logger 換成 `pino` 或更換寄信服務，只需改動 `container.ts`。
3. **三層資料邊界（DTO / Domain / DB Record）**
   - HTTP 邊界以 Zod 驗證並與資料庫欄位規則對齊；Repository 內部負責將 PocketBase Record 映射為純淨的 `Domain Model`，避免框架欄位向外洩漏。
4. **三層測試策略**
   - `src/services/__tests__/`：純單元測試，驗證業務規則與失敗路徑。
   - `src/__tests__/app.test.ts`：Hono 路由測試，驗證密鑰（403）、登入（401）與 DTO（400）。
   - `test/e2e/`：啟動真實 PocketBase 執行檔與 Hono Server，驗證 `pb_migrations`、`proxy.pb.js`、寫入落庫與 API Rules 權限邊界。
5. **日後擴充備忘（Streaming）**
   - JS 版 `pb_hooks` 的 `$http.send()` 為同步等待完整回應，不支援即時串流（如 AI SSE）。若日後需要透過 PocketBase 提供 Streaming，可改用 Golang 擴充編譯 PocketBase，並以 `ReverseProxy`（`FlushInterval: -1`）透傳內網 Hono 串流。

## 目錄結構

```text
pocketbase-hono/
├── docker-compose.yml                # PocketBase (:8090 對外) + Hono (:3000 僅內網)
├── Dockerfile                        # Hono 服務 Image
├── .dockerignore                     # 排除 pocketbase/ 與 pb_data/
├── .env.example                      # 環境變數範本
├── package.json
├── tsconfig.json
├── pocketbase/
│   ├── Dockerfile                    # 官方建議 Alpine + SHA256 校驗建置
│   ├── pb_hooks/
│   │   └── proxy.pb.js               # /api/custom/{path...} 統一轉接層
│   └── pb_migrations/                # Schema 版控
├── src/
│   ├── index.ts                      # Server 入口
│   ├── app.ts                        # Hono 路由、Zod DTO 驗證、匯出 AppType (Hono RPC)
│   ├── container.ts                  # 手動 DI（Composition Root）
│   ├── domain/                       # 領域物件（Domain Models）
│   ├── dto/                          # Zod 請求/回應 DTO
│   ├── ports/                        # 抽象介面（Logger / Mailer / Repo）
│   ├── services/                     # 商業邏輯與單元測試 (__tests__/)
│   ├── repos/                        # PocketBase SDK 實作與 toDomain 映射
│   ├── clients/                      # 外部服務客戶端
│   └── __tests__/                    # Hono 路由整合測試
└── test/
    ├── support/stack.ts              # 真實 PocketBase + Hono E2E 啟動器
    └── e2e/                          # 端對端測試
```

## 快速啟動

### 1. 設定環境變數
```bash
cp .env.example .env
```

### 2. Docker Compose 啟動
```bash
docker compose up -d --build
```
- PocketBase 對外入口：`http://localhost:8090`
- PocketBase Admin UI：`http://localhost:8090/_/`
- 測試轉接至內網 Hono：`GET http://localhost:8090/api/custom/health`

### 3. 本機開發與測試
```bash
npm install
npm run typecheck
npm test        # 單元測試與 Hono 路由測試（src/）
npm run dev
```

### 4. 執行 E2E 端對端測試
需準備與 `pocketbase/Dockerfile` 相同版本（`0.40.6`）的 PocketBase 執行檔，透過 `PB_BIN` 指定路徑：
```powershell
$env:PB_BIN="C:\path\to\pocketbase.exe"; npm run test:e2e
```
