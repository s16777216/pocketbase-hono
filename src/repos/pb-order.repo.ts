import type PocketBase from 'pocketbase';
import type { Order } from '../domain/order.js';
import type { OrderRepo } from '../ports/order.repo.js';

// PocketBase 原始資料表結構（僅限 Repo 內部使用，不向外洩漏）
interface PbOrderRecord {
  id: string;
  user: string;
  amount: number;
  status: 'paid' | 'pending' | 'cancelled';
  created: string;
}

function toDomain(record: PbOrderRecord): Order {
  return {
    id: record.id,
    userId: record.user,
    amount: record.amount,
    status: record.status,
    createdAt: record.created,
  };
}

export class PocketBaseOrderRepo implements OrderRepo {
  constructor(private readonly pb: PocketBase) {}

  async createOrder(userId: string, amount: number): Promise<Order> {
    const record = await this.pb.collection('orders').create<PbOrderRecord>({
      user: userId,
      amount,
      status: 'paid',
    });

    return toDomain(record);
  }
}
