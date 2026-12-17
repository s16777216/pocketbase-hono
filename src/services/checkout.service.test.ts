import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import type { Services } from '../container.js';
import type { Order } from '../domain/order.js';
import type { Logger } from '../ports/logger.port.js';
import type { Mailer } from '../ports/mailer.port.js';
import type { OrderRepo } from '../ports/order.repo.js';
import { CheckoutService } from './checkout.service.js';

const sampleOrder: Order = {
  id: 'order_123',
  userId: 'user_1',
  amount: 500,
  status: 'pending',
  createdAt: '2026-12-17T00:00:00.000Z',
};

describe('CheckoutService (手動 DI 單元測試)', () => {
  it('建立訂單後應寄送收據並記錄含 requestId 的 log', async () => {
    const mockRepo: OrderRepo = {
      createOrder: vi.fn().mockResolvedValue(sampleOrder),
    };
    const mockMailer: Mailer = {
      sendReceipt: vi.fn().mockResolvedValue(undefined),
    };
    const mockLogger: Logger = {
      info: vi.fn(),
      error: vi.fn(),
    };

    const service = new CheckoutService(mockRepo, mockMailer, mockLogger);
    const result = await service.execute('user_1', 500, 'req-42');

    expect(result).toEqual(sampleOrder);
    expect(mockRepo.createOrder).toHaveBeenCalledWith('user_1', 500);
    expect(mockMailer.sendReceipt).toHaveBeenCalledWith('user_1', 'order_123');
    expect(mockLogger.info).toHaveBeenCalledWith('Order checkout completed', {
      requestId: 'req-42',
      userId: 'user_1',
      orderId: 'order_123',
      amount: 500,
    });
  });
});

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
