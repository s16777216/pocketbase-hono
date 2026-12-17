export interface Order {
  id: string;
  userId: string;
  amount: number;
  status: 'paid' | 'pending' | 'cancelled';
  createdAt: string;
}
