import { z } from 'zod';

export const checkoutRequestSchema = z.object({
  amount: z.number().positive('金額必須大於 0'),
});

export type CheckoutRequestDto = z.infer<typeof checkoutRequestSchema>;
