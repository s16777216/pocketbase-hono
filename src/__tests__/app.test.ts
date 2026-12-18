import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { Services } from '../container.js';
import type { Order } from '../domain/order.js';

const sampleOrder: Order = {
  id: 'order_123',
  userId: 'user_1',
  amount: 500,
  status: 'pending',
  createdAt: '2026-12-17T00:00:00.000Z',
};

describe('Hono App 路由、權限與 DTO 驗證測試', () => {
  const mockServices = {
    logger: { info: vi.fn(), error: vi.fn() },
    checkout: { execute: vi.fn().mockResolvedValue(sampleOrder) },
  } as unknown as Services;

  const app = createApp(mockServices, 'test-secret');

  it('未設定 INTERNAL_SECRET 時應啟動失敗（fail-fast）', () => {
    expect(() => createApp(mockServices, '')).toThrow(
      'INTERNAL_SECRET is required',
    );
  });

  it('缺少 X-Webhook-Secret 應回傳 403', async () => {
    const res = await app.request('/internal/health');
    expect(res.status).toBe(403);
  });

  it('帶入錯誤的 X-Webhook-Secret 應回傳 403', async () => {
    const res = await app.request('/internal/health', {
      headers: { 'X-Webhook-Secret': 'wrong-secret' },
    });
    expect(res.status).toBe(403);
  });

  it('公開路由 /internal/health 帶正確密鑰應回傳 200', async () => {
    const res = await app.request('/internal/health', {
      headers: { 'X-Webhook-Secret': 'test-secret', 'X-Request-Id': 'req-1' },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, requestId: 'req-1' });
  });

  it('受保護路由 /internal/checkout 未帶 X-User-Id 應回傳 401', async () => {
    const res = await app.request('/internal/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': 'test-secret',
      },
      body: JSON.stringify({ amount: 500 }),
    });
    expect(res.status).toBe(401);
  });

  it('DTO 驗證失敗（amount <= 0）應回傳 400', async () => {
    const res = await app.request('/internal/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': 'test-secret',
        'X-User-Id': 'user_1',
      },
      body: JSON.stringify({ amount: -10 }),
    });
    expect(res.status).toBe(400);
  });

  it('受保護路由 /internal/checkout 帶齊密鑰、X-User-Id 與合法 DTO 應回傳 200', async () => {
    const res = await app.request('/internal/checkout', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': 'test-secret',
        'X-User-Id': 'user_1',
        'X-Request-Id': 'req-99',
      },
      body: JSON.stringify({ amount: 500 }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, order: sampleOrder });
  });
});
