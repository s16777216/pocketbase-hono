import type { Order } from '../domain/order.js';

export interface OrderRepo {
  createOrder(userId: string, amount: number): Promise<Order>;
}
