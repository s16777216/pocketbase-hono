import type { Logger } from '../ports/logger.port.js';
import type { Mailer } from '../ports/mailer.port.js';
import type { OrderRepo } from '../ports/order.repo.js';

export class CheckoutService {
  constructor(
    private readonly orderRepo: OrderRepo,
    private readonly mailer: Mailer,
    private readonly logger: Logger,
  ) {}

  async execute(userId: string, amount: number, requestId = '') {
    if (amount <= 0) {
      throw new Error('Amount must be greater than 0');
    }

    const order = await this.orderRepo.createOrder(userId, amount);
    await this.mailer.sendReceipt(userId, order.id);

    this.logger.info('Order checkout completed', {
      requestId,
      userId,
      orderId: order.id,
      amount,
    });

    return order;
  }
}
