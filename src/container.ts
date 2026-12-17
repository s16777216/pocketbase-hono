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

  // Server 端共用單一 SDK 實例時務必關閉 autoCancellation，避免併發請求互相取消
  pb.autoCancellation(false);

  const superuserEmail = process.env.PB_SUPERUSER_EMAIL || '';
  const superuserPassword = process.env.PB_SUPERUSER_PASSWORD || '';

  let authPromise: Promise<void> | null = null;
  const ensureSuperuserAuth = async () => {
    if (pb.authStore.isValid) return;
    if (!superuserEmail || !superuserPassword) {
      throw new Error('PB_SUPERUSER_EMAIL and PB_SUPERUSER_PASSWORD are required');
    }
    if (!authPromise) {
      authPromise = pb
        .collection('_superusers')
        .authWithPassword(superuserEmail, superuserPassword)
        .then(() => undefined)
        .finally(() => {
          authPromise = null;
        });
    }
    await authPromise;
  };

  const orderRepo = new PocketBaseOrderRepo(pb, ensureSuperuserAuth);
  const mailer = new ConsoleMailer(logger);

  // 只暴露抽象/Service，不直接對路由層暴露具體的 PocketBase 實例（符合 DIP）
  return {
    logger,
    checkout: new CheckoutService(orderRepo, mailer, logger),
  };
}

export type Services = ReturnType<typeof createServices>;
