/// <reference path="../pb_data/types.d.ts" />
// 統一攔截 /api/custom/{path...} 並轉發至內網 Hono 服務 /{path}
// 注意：PocketBase 的 handler 在獨立環境執行，讀不到檔案層或外層迴圈的變數，必須從 e.request 讀取。

for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
  routerAdd(method, "/api/custom/{path...}", (e) => {
    const base = $os.getenv("HONO_INTERNAL_URL") || "http://127.0.0.1:3000";
    const subPath = e.request.pathValue("path");
    const query = e.request.url.rawQuery;
    const verb = e.request.method;

    // 只有一般使用者 collection（預設 users）的登入身分會轉送，避免 superuser 誤當一般使用者
    const isUser = e.auth && e.auth.collection().name === "users";

    // 透傳或產生 X-Request-Id，方便跨服務追蹤 Log
    const requestId =
      e.request.header.get("X-Request-Id") || $security.randomString(16);

    const reqOptions = {
      url: `${base}/${subPath}${query ? "?" + query : ""}`,
      method: verb,
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": $os.getenv("INTERNAL_SECRET") || "",
        "X-User-Id": isUser ? e.auth.id : "",
        "X-Request-Id": requestId,
      },
      timeout: 15,
    };

    if (verb !== "GET" && verb !== "DELETE") {
      reqOptions.body = JSON.stringify(e.requestInfo().body);
    }

    try {
      const res = $http.send(reqOptions);
      return e.json(res.statusCode, res.json);
    } catch (err) {
      console.error(`[proxy][${requestId}] 轉發失敗:`, err);
      return e.json(502, { error: "Bad Gateway", requestId });
    }
  });
}
