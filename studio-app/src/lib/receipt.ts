import { supabase } from "@/lib/supabase";
import { isDemo } from "@/lib/demo";

export interface ReceiptLine {
  session_id: string;
  title: string;
  language: string;
  verified_seconds: number;
  base_rate_usd: number;
  quality_tier: string | null;
  multiplier: number;
  amount_usd: number;
  date: string;
}

export interface Receipt {
  id: string;
  paid_at: string;
  amount_usd: number;
  rail: string;
  reference: string | null;
  rally_count: number;
  total_seconds: number;
  lines: ReceiptLine[];
  alias: string | null;
  speaker_id: string;
}

export async function myReceipt(pid: string): Promise<Receipt> {
  if (isDemo()) throw new Error("not in demo");
  const { data, error } = await supabase.rpc("my_receipt", { pid });
  if (error) throw new Error(error.message);
  return data as Receipt;
}
