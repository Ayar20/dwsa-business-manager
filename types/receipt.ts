export interface ReceiptItem {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export type PaymentMethod = "Cash" | "POS / Card" | "Bank Transfer" | "Credit" | "Paystack";

export interface ReceiptData {
  receiptNumber: string;
  date: string;
  time: string;
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
  storeLogo?: string;
  currency: string;
  cashierName: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethod: PaymentMethod;
  items: ReceiptItem[];
  subtotal: number;
  discount?: number;
  total: number;
  notes?: string;
}

export interface ReceiptContext {
  storeName: string;
  address: string;
  phone: string;
  email: string;
  logoUrl: string;
  currency: string;
  cashierName: string;
}
