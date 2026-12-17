import PocketBase from 'pocketbase';
import { ConsoleMailer } from './clients/console.mailer.js';
import type { Logger } from './ports/logger.port.js';
import { PocketBaseOrderRepo } from './repos/pb-order.repo.js';
import { CheckoutService } from './services/checkout.service.js';

// 預設使用 console，日後上線可直接在這裡無痛替換為 pino
function createConsoleLogger(): Logger {
  return {
    info(message, meta) {
      console.log(JSON.stringify({ level: 'info', message, ...meta }));
    },
    error(message, meta) {
      console.error(JSON.stringify({ level: 'error', message, ...meta }));
    },
  };
}

export function createServices() {
  const logger = createConsoleLogger();
  const pb = new PocketBase(process.env.PB_URL || 'http://127.0.0.1:8090');

  const orderRepo = new PocketBaseOrderRepo(pb);
  const mailer = new ConsoleMailer(logger);

  // 只暴露抽象/Service，不直接對路由層暴露具體的 PocketBase 實例（符合 DIP）
  return {
    logger,
    checkout: new CheckoutService(orderRepo, mailer, logger),
  };
}

export type Services = ReturnType<typeof createServices>;
