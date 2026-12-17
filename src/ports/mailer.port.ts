export interface Mailer {
  sendReceipt(userId: string, orderId: string): Promise<void>;
}
