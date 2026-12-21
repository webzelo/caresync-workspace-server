import { env } from "../../config/env.js";
import { AppError } from "../../utils/app-error.js";

export interface SslcommerzInitPayload {
  total_amount: number;
  currency: string;
  tran_id: string;
  success_url: string;
  fail_url: string;
  cancel_url: string;
  ipn_url: string;
  shipping_method: "NO";
  product_name: string;
  product_category: string;
  product_profile: "general" | "non-physical-goods";
  cus_name: string;
  cus_email: string;
  cus_add1: string;
  cus_city: string;
  cus_postcode: string;
  cus_country: string;
  cus_phone: string;
  value_a?: string; // appointmentId
  value_b?: string; // patientId
}

export interface SslcommerzInitResponse {
  status?: string;
  failedreason?: string;
  sessionkey?: string;
  GatewayPageURL?: string;
  redirectGatewayURL?: string;
  [key: string]: unknown;
}

export interface SslcommerzValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string | number;
  currency?: string;
  currency_type?: string;
  store_amount?: string | number;
  card_type?: string;
  risk_level?: string;
  risk_title?: string;
  [key: string]: unknown;
}

function getSslConfig() {
  const storeId = env.SSLCOMMERZ_STORE_ID;
  const storePasswd = env.SSLCOMMERZ_STORE_PASSWORD;
  if (!storeId || !storePasswd) {
    throw new AppError(503, "SSLCommerz is not configured on the server.");
  }

  const sandbox = env.SSLCOMMERZ_IS_SANDBOX;
  const initUrl =
    env.SSLCOMMERZ_INIT_URL ??
    (sandbox
      ? "https://sandbox.sslcommerz.com/gwprocess/v4/api.php"
      : "https://securepay.sslcommerz.com/gwprocess/v4/api.php");
  const validationUrl =
    env.SSLCOMMERZ_VALIDATION_URL ??
    (sandbox
      ? "https://sandbox.sslcommerz.com/validator/api/validationserverAPI.php"
      : "https://securepay.sslcommerz.com/validator/api/validationserverAPI.php");

  return { storeId, storePasswd, initUrl, validationUrl };
}

export function getServerBaseUrl(): string {
  return (env.SERVER_URL ?? env.BETTER_AUTH_BASE_URL ?? `http://localhost:${env.PORT}`).replace(/\/$/, "");
}

export function getClientBaseUrl(): string {
  return env.CLIENT_URL.replace(/\/$/, "");
}

export async function initiateSslcommerzSession(
  payload: SslcommerzInitPayload,
): Promise<SslcommerzInitResponse> {
  const { storeId, storePasswd, initUrl } = getSslConfig();
  const body = new URLSearchParams();
  const fullPayload: Record<string, unknown> = {
    store_id: storeId,
    store_passwd: storePasswd,
    ...payload,
  };
  for (const [key, value] of Object.entries(fullPayload)) {
    if (value === undefined || value === null) continue;
    body.append(key, String(value));
  }

  const response = await fetch(initUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  const text = await response.text();
  let data: SslcommerzInitResponse;
  try {
    data = JSON.parse(text) as SslcommerzInitResponse;
  } catch {
    throw new AppError(502, "SSLCommerz returned an invalid initiation response.");
  }

  if (!response.ok) {
    throw new AppError(502, "SSLCommerz initiation request failed.", {
      status: response.status,
      reason: data.failedreason,
    });
  }

  return data;
}

export async function validateSslcommerzTransaction(params: {
  valId: string;
}): Promise<SslcommerzValidationResponse> {
  const { storeId, storePasswd, validationUrl } = getSslConfig();
  const url = new URL(validationUrl);
  url.searchParams.set("val_id", params.valId);
  url.searchParams.set("store_id", storeId);
  url.searchParams.set("store_passwd", storePasswd);
  url.searchParams.set("format", "json");

  const response = await fetch(url);
  const text = await response.text();
  let data: SslcommerzValidationResponse;
  try {
    data = JSON.parse(text) as SslcommerzValidationResponse;
  } catch {
    throw new AppError(502, "SSLCommerz returned an invalid validation response.");
  }

  if (!response.ok) {
    throw new AppError(502, "SSLCommerz validation request failed.", { status: response.status });
  }
  return data;
}

export function isSslcommerzValidStatus(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const normalized = status.trim().toUpperCase();
  return normalized === "VALID" || normalized === "VALIDATED";
}
