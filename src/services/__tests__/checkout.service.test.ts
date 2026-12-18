import { describe, expect, it, vi } from 'vitest';
import type { Order } from '../../domain/order.js';
import type { Logger } from '../../ports/logger.port.js';
import type { Mailer } from '../../ports/mailer.port.js';
import type { OrderRepo } from '../../ports/order.repo.js';
import { CheckoutService } from '../checkout.service.js';

const sampleOrder: Order = {
  id: 'order_123',
  userId: 'user_1',
  amount: 500,
  status: 'pending',
  createdAt: '2026-12-17T00:00:00.000Z',
};

function createMocks() {
  const orderRepo: OrderRepo = {
    createOrder: vi.fn().mockResolvedValue(sampleOrder),
  };
  const mailer: Mailer = {
    sendReceipt: vi.fn().mockResolvedValue(undefined),
  };
  const logger: Logger = {
    info: vi.fn(),
    error: vi.fn(),
  };
  return { orderRepo, mailer, logger };
}

describe('CheckoutService', () => {
  it('建立訂單後應寄送收據並記錄含 requestId 的 log', async () => {
    const { orderRepo, mailer, logger } = createMocks();
    const service = new CheckoutService(orderRepo, mailer, logger);

    const result = await service.execute('user_1', 500, 'req-42');

    expect(result).toEqual(sampleOrder);
    expect(orderRepo.createOrder).toHaveBeenCalledWith('user_1', 500);
    expect(mailer.sendReceipt).toHaveBeenCalledWith('user_1', 'order_123');
    expect(logger.info).toHaveBeenCalledWith('Order checkout completed', {
      requestId: 'req-42',
      userId: 'user_1',
      orderId: 'order_123',
      amount: 500,
    });
  });

  it('金額 <= 0 時應拋出錯誤且不寫入訂單', async () => {
    const { orderRepo, mailer, logger } = createMocks();
    const service = new CheckoutService(orderRepo, mailer, logger);

    await expect(service.execute('user_1', 0)).rejects.toThrow(
      'Amount must be greater than 0',
    );
    expect(orderRepo.createOrder).not.toHaveBeenCalled();
    expect(mailer.sendReceipt).not.toHaveBeenCalled();
  });

  it('訂單建立失敗時不應呼叫寄送收據', async () => {
    const { orderRepo, mailer, logger } = createMocks();
    vi.mocked(orderRepo.createOrder).mockRejectedValueOnce(
      new Error('DB write failed'),
    );
    const service = new CheckoutService(orderRepo, mailer, logger);

    await expect(service.execute('user_1', 500)).rejects.toThrow(
      'DB write failed',
    );
    expect(mailer.sendReceipt).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
