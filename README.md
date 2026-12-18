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
