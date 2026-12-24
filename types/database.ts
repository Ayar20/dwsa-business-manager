export type BusinessType = 
  | 'provision' 
  | 'boutique' 
  | 'grains' 
  | 'children_shop' 
  | 'salon' 
  | 'tailoring' 
  | 'laundry' 
  | 'repairs' 
  | 'catering' 
  | 'service' 
  | 'hybrid'
  | 'other'
  | (string & {});
export type UserRole = 'owner' | 'staff' | 'superadmin';
export type TransactionType = 'income' | 'expense';

export interface Store {
  id: string;
  name: string;
  business_type: BusinessType;
  currency: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  logo_url?: string | null;
  payout_bank_code?: string | null;
  payout_bank_name?: string | null;
  payout_account_number?: string | null;
  payout_account_name?: string | null;
  paystack_subaccount_code?: string | null;
  paystack_subaccount_active?: boolean;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  store_id: string;
  email: string;
  full_name: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  store_id: string;
  name: string;
  category: string | null;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  is_service?: boolean;
  barcode?: string | null;
  expiry_date?: string | null;
  reorder_threshold?: number;
  /** False when unit_cost was redacted for a staff (non-owner) session. */
  cost_visible?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Transaction {
  id: string;
  store_id: string;
  type: TransactionType;
  category: string;
  amount: number;
  description: string | null;
  payment_method?: string | null;
  receipt_number?: string | null;
  customer_phone?: string | null;
  loyalty_points_earned?: number;
  loyalty_points_redeemed?: number;
  items_json?: Array<{ name: string; quantity: number; unitPrice: number; total: number }> | null;
  date: string;
  created_at: string;
  updated_at: string;
}

export interface StorePnLSummary {
  store_id: string;
  total_income: number;
  total_expense: number;
  net_profit: number;
}

export type CreditStatus = 'unpaid' | 'partially_paid' | 'settled';

export interface CustomerCredit {
  id: string;
  store_id: string;
  customer_name: string;
  customer_phone?: string | null;
  amount_due: number;
  amount_paid: number;
  description?: string | null;
  due_date?: string | null;
  status: CreditStatus;
  receipt_number?: string | null;
  created_at: string;
  updated_at: string;
}

export type PlanTier = 'starter' | 'growth' | 'enterprise' | 'pro';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled';
export type SubscriptionInterval = 'monthly' | 'annually';

export interface Subscription {
  id: string;
  store_id: string;
  plan_tier: PlanTier;
  status: SubscriptionStatus;
  interval: SubscriptionInterval;
  amount: number;
  currency: string;
  paystack_customer_code?: string | null;
  paystack_subscription_code?: string | null;
  paystack_plan_code?: string | null;
  paystack_email_token?: string | null;
  last_payment_reference?: string | null;
  trial_ends_at: string;
  current_period_start: string;
  current_period_end: string;
  created_at: string;
  updated_at: string;
}

export type ShiftStatus = 'open' | 'closed';

export interface CashierShift {
  id: string;
  store_id: string;
  cashier_id: string | null;
  cashier_name: string;
  start_time: string;
  end_time: string | null;
  opening_cash: number;
  expected_cash: number;
  actual_cash: number;
  cash_variance: number;
  pos_card_total: number;
  bank_transfer_total: number;
  credit_sales_total: number;
  total_sales: number;
  transactions_count: number;
  cash_drops: number;
  closing_notes: string | null;
  status: ShiftStatus;
  created_at: string;
  updated_at: string;
}

export interface CashDrop {
  id: string;
  shift_id: string;
  store_id: string;
  amount: number;
  reason: string;
  created_at: string;
}

export type SupplierPaymentStatus = 'unpaid' | 'partial' | 'paid';
export type SupplierInvoiceStatus = 'pending' | 'received' | 'cancelled';

export interface Supplier {
  id: string;
  store_id: string;
  name: string;
  company_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  payment_terms: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupplierInvoice {
  id: string;
  store_id: string;
  supplier_id: string | null;
  supplier_name: string;
  invoice_number: string;
  total_amount: number;
  paid_amount: number;
  payment_status: SupplierPaymentStatus;
  status: SupplierInvoiceStatus;
  notes: string | null;
  invoice_date: string;
  created_at: string;
  updated_at: string;
  items?: SupplierInvoiceItem[];
}

export interface SupplierInvoiceItem {
  id: string;
  invoice_id: string;
  store_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  created_at: string;
}

export interface StoreMember {
  id: string;
  user_id: string;
  store_id: string;
  role: string;
  is_active: boolean;
  store_name?: string;
  business_type?: BusinessType;
  currency?: string;
  created_at: string;
}

export type VipTier = 'Regular' | 'Bronze' | 'Silver' | 'Gold' | 'Platinum';

export interface Customer {
  id: string;
  store_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  address: string | null;
  total_spend: number;
  visits_count: number;
  loyalty_points: number;
  vip_tier: VipTier;
  notes: string | null;
  created_at: string;
  updated_at: string;
}
