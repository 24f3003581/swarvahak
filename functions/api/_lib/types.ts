export interface Env {
  DB: D1Database;
  ADMIN_KEY?: string;
  UPI_ID?: string;
  PAYEE_NAME?: string;
  OWNER_WHATSAPP?: string;
  UPI_WEBHOOK_SECRET?: string;
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
  BREVO_API_KEY?: string;
  BREVO_FROM_EMAIL?: string;
  GMAIL_BRIDGE_URL?: string;
  GMAIL_BRIDGE_SECRET?: string;
  OWNER_ALERT_EMAIL?: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  newsletter: boolean;
  role: string;
  createdAt: number;
}

export interface PlanRow {
  id: string;
  code: string;
  title: string;
  badge: string;
  price_inr: number;
  billing_label: string;
  short_label: string;
  summary: string;
  note: string;
  availability: string;
  active: number;
  sort_order: number;
}
