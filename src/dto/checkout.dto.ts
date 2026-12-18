import { z } from 'zod';

// 與 PocketBase orders.amount（onlyInt: true, min: 1）使用同一套驗證規則
export const checkoutRequestSchema = z.object({
  amount: z.number().int('金額必須為整數').min(1, '金額必須大於或等於 1'),
});

export type CheckoutRequestDto = z.infer<typeof checkoutRequestSchema>;
