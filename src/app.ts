import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { logger as honoLogger } from 'hono/logger';
import { createServices, type Services } from './container.js';
import { checkoutRequestSchema } from './dto/checkout.dto.js';

export type AppEnv = {
  Variables: {
    userId: string;
    requestId: string;
    services: Services;
  };
};

// 可重用的登入檢查 Middleware（僅掛在需要登入的路由）
const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const userId = c.req.header('X-User-Id');
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  c.set('userId', userId);
  await next();
});

export function createApp(
  services: Services = createServices(),
  internalSecret: string = process.env.INTERNAL_SECRET || '',
) {
  if (!internalSecret) {
    throw new Error('INTERNAL_SECRET is required');
  }

  const app = new Hono<AppEnv>()
    .use('*', honoLogger())
    // 1. 統一驗證請求來源是否為 PocketBase，並注入 Service 容器與 Request ID
    .use('*', async (c, next) => {
      if (c.req.header('X-Webhook-Secret') !== internalSecret) {
        return c.json({ error: 'Forbidden' }, 403);
      }
      c.set('requestId', c.req.header('X-Request-Id') || '');
      c.set('services', services);
      await next();
    })
    // 公開路由（免登入）— 對應 PocketBase GET /api/custom/health
    .get('/health', (c) => {
      return c.json({
        ok: true,
        requestId: c.get('requestId'),
      });
    })
    // 受保護路由（需登入 + Zod DTO 執行期驗證）— 對應 PocketBase POST /api/custom/checkout
    .post(
      '/checkout',
      requireAuth,
      zValidator('json', checkoutRequestSchema),
      async (c) => {
        const userId = c.get('userId');
        const requestId = c.get('requestId');
        const { amount } = c.req.valid('json');

        const order = await c
          .get('services')
          .checkout.execute(userId, amount, requestId);
        return c.json({ ok: true, order });
      },
    );

  return app;
}

export type AppType = ReturnType<typeof createApp>;
