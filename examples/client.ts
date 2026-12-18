/**
 * 前端串接範例：PocketBase SDK + Hono RPC (hc)
 *
 * 前端只需連線 PocketBase 單一公開入口：
 * - 80% 一般操作（登入、查詢訂單、Realtime、檔案縮圖）直接走 PocketBase SDK
 * - 20% 自訂商業邏輯透過 Hono RPC (hc) 穿透 /api/custom/*，享有完整端對端型別補全
 */
import { hc } from 'hono/client';
import PocketBase from 'pocketbase';
import type { AppType } from '../src/app.js';

const PB_URL = 'http://localhost:8090';

// 1. 建立 PocketBase Client（負責登入與一般資料查詢）
export const pb = new PocketBase(PB_URL);

// 2. 建立 Hono RPC Client，指向 PocketBase 的 /api/custom 轉接入口
export const api = hc<AppType>(`${PB_URL}/api/custom`, {
  headers: () => ({
    Authorization: pb.authStore.token,
  }),
});

// 3. 實際呼叫範例
async function demo() {
  // 公開端點：GET http://localhost:8090/api/custom/health
  const healthRes = await api.health.$get();
  const health = await healthRes.json();
  console.log('Health:', health);

  // 原生登入（Email/密碼或 OAuth2）
  await pb.collection('users').authWithPassword('alice@example.com', 'password1234');

  // 自訂商業邏輯：POST http://localhost:8090/api/custom/checkout
  // amount 若傳錯型別（例如字串），TypeScript 會直接報錯
  const checkoutRes = await api.checkout.$post({
    json: { amount: 500 },
  });

  if (checkoutRes.ok) {
    const data = await checkoutRes.json();
    console.log('Created order:', data.order.id, data.order.status);
  }

  // 直接用 PocketBase SDK 查詢自己的訂單（受 listRule 保護）
  const myOrders = await pb.collection('orders').getFullList();
  console.log('My orders:', myOrders);
}

void demo;
