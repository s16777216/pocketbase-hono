import PocketBase from 'pocketbase';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startStack, type TestStack } from '../support/stack.js';

const pbBin = process.env.PB_BIN;

describe('E2E: PocketBase -> proxy.pb.js -> Hono -> orders', () => {
  let stack: TestStack;

  beforeAll(async () => {
    if (!pbBin) {
      throw new Error(
        'PB_BIN environment variable is required to run E2E tests (e.g. PB_BIN=/path/to/pocketbase npm run test:e2e)',
      );
    }
    stack = await startStack(pbBin);
  }, 20_000);

  afterAll(async () => {
    if (stack) {
      await stack.stop();
    }
  });

  it('公開轉接端點 /api/custom/health 應可由 PocketBase 轉發至 Hono', async () => {
    const res = await fetch(`${stack.pbUrl}/api/custom/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; requestId: string };
    expect(body.ok).toBe(true);
    expect(body.requestId).toBeTruthy();
  });

  it('已登入使用者透過 /api/custom/checkout 建立訂單，且回傳完整欄位與權限邊界生效', async () => {
    // 1. 建立兩個測試使用者
    await stack.superuserPb.collection('users').create({
      email: 'alice@example.com',
      password: 'password1234',
      passwordConfirm: 'password1234',
    });
    await stack.superuserPb.collection('users').create({
      email: 'bob@example.com',
      password: 'password1234',
      passwordConfirm: 'password1234',
    });

    const alicePb = new PocketBase(stack.pbUrl);
    await alicePb
      .collection('users')
      .authWithPassword('alice@example.com', 'password1234');

    const bobPb = new PocketBase(stack.pbUrl);
    await bobPb
      .collection('users')
      .authWithPassword('bob@example.com', 'password1234');

    // 2. Alice 透過 PocketBase 公開入口呼叫 /api/custom/checkout
    const checkoutRes = await fetch(`${stack.pbUrl}/api/custom/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: alicePb.authStore.token,
      },
      body: JSON.stringify({ amount: 500 }),
    });
    expect(checkoutRes.status).toBe(200);
    const checkoutBody = (await checkoutRes.json()) as {
      ok: boolean;
      order: {
        id: string;
        userId: string;
        amount: number;
        status: string;
        createdAt: string;
      };
    };
    expect(checkoutBody.ok).toBe(true);
    expect(checkoutBody.order.amount).toBe(500);
    expect(checkoutBody.order.status).toBe('pending');
    expect(checkoutBody.order.createdAt).toBeTruthy();

    // 3. Alice 可以從 PocketBase 查到自己剛建立的訂單
    const aliceOrders = await alicePb.collection('orders').getFullList();
    expect(aliceOrders).toHaveLength(1);
    expect(aliceOrders[0].id).toBe(checkoutBody.order.id);

    // 4. Bob 看不到 Alice 的訂單（listRule 生效）
    const bobOrders = await bobPb.collection('orders').getFullList();
    expect(bobOrders).toHaveLength(0);

    // 5. Alice 無法繞過 Hono 直接對 PocketBase 新增 orders（createRule: null 生效）
    await expect(
      alicePb.collection('orders').create({
        user: alicePb.authStore.record?.id,
        amount: 1,
        status: 'paid',
      }),
    ).rejects.toThrow();
  });
});
