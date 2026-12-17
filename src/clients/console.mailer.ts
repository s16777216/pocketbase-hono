import type { Logger } from '../ports/logger.port.js';
import type { Mailer } from '../ports/mailer.port.js';

export class ConsoleMailer implements Mailer {
  constructor(private readonly logger: Logger) {}

  async sendReceipt(userId: string, orderId: string): Promise<void> {
    this.logger.info('Sending receipt email (mock)', { userId, orderId });
  }
}
