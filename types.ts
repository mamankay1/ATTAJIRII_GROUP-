import z from "zod";

// User types
export const UserSchema = z.object({
  id: z.number(),
  email: z.string(),
  name: z.string(),
  phone: z.string().nullable(),
  lga: z.string().nullable(),
  pickup_center_id: z.number().nullable(),
  is_admin: z.boolean(),
  wallet_balance: z.number(),
  referral_code: z.string().nullable(),
  referred_by: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type User = z.infer<typeof UserSchema>;

// Product types
export const ProductSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  price: z.number(),
  stock_quantity: z.number(),
  category: z.string().nullable(),
  image_url: z.string().optional(),
  is_available: z.boolean(),
  variantsGroupTag: z.string().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Product = z.infer<typeof ProductSchema>;

// Order types
export const OrderSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  pickup_center_id: z.number().nullable(),
  total_amount: z.number(),
  status: z.string(),
  payment_method: z.string().nullable(),
  delivery_notes: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Order = z.infer<typeof OrderSchema>;

// Order item types
export const OrderItemSchema = z.object({
  id: z.number(),
  order_id: z.number(),
  product_id: z.number(),
  quantity: z.number(),
  unit_price: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type OrderItem = z.infer<typeof OrderItemSchema>;

// Pickup center types
export const PickupCenterSchema = z.object({
  id: z.number(),
  name: z.string(),
  address: z.string(),
  lga: z.string(),
  phone: z.string().nullable(),
  is_active: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type PickupCenter = z.infer<typeof PickupCenterSchema>;

// Referral types
export const ReferralSchema = z.object({
  id: z.number(),
  referrer_user_id: z.number(),
  referred_user_id: z.number(),
  reward_amount: z.number(),
  is_rewarded: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Referral = z.infer<typeof ReferralSchema>;

// Withdrawal types
export const WithdrawalSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  amount: z.number(),
  bank_name: z.string(),
  account_number: z.string(),
  account_name: z.string(),
  status: z.string(),
  processed_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type Withdrawal = z.infer<typeof WithdrawalSchema>;

// User stats types
export const UserStatsSchema = z.object({
  id: z.number(),
  user_id: z.number(),
  total_orders: z.number(),
  completed_orders: z.number(),
  pending_orders: z.number(),
  total_savings: z.number(),
  referral_earnings: z.number(),
  direct_referrals: z.number(),
  indirect_referrals: z.number(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type UserStats = z.infer<typeof UserStatsSchema>;

// Cart item type (frontend only)
export interface CartItem {
  product: Product;
  quantity: number;
}

// Stats type for dashboard
export interface DashboardStats {
  totalUsers: number;
  totalOrders: number;
  totalEarnings: number;
  mealsShared: number;
}
