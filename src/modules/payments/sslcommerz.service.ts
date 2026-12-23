import SSLCommerzPayment from "sslcommerz-lts";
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
  shipping_method: string;
  product_name: string;
  product_category: string;
  product_profile: string;
  cus_name: string;
  cus_email: string;
  cus_add1: string;
  cus_city: string;
  cus_postcode: string;
  cus_country: string;
  cus_phone: string;
  value_a?: string; // appointmentId
  value_b?: string; // patientId

  // Optional fields sent by sslcommerz-lts. Defaults are filled in below.
  productcategory?: string;
  cus_add2?: string;
  cus_state?: string;
  cus_fax?: string;
  num_of_item?: number;
  ship_name?: string;
  ship_add1?: string;
  ship_add2?: string;
  ship_city?: string;
  shipcity?: string;
  ship_state?: string;
  ship_postcode?: string | number;
  ship_country?: string;
  [key: string]: unknown;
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

interface SslConfig {
  storeId: string;
  storePasswd: string;
  isLive: boolean;
  initUrl?: string;
  validationUrl?: string;
}

function getSslConfig(): SslConfig {
  const storeId = env.SSLCOMMERZ_STORE_ID;
  const storePasswd = env.SSLCOMMERZ_STORE_PASSWORD;
  if (!storeId || !storePasswd) {
    throw new AppError(503, "SSLCommerz is not configured on the server.");
  }

  return {
    storeId,
    storePasswd,
    isLive: !env.SSLCOMMERZ_IS_SANDBOX,
    initUrl: env.SSLCOMMERZ_INIT_URL,
    validationUrl: env.SSLCOMMERZ_VALIDATION_URL,
  };
}

function createClient(config: SslConfig): SSLCommerzPayment {
  return new SSLCommerzPayment(config.storeId, config.storePasswd, config.isLive);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeResponse(value: unknown, operation: "initiation" | "validation"): Record<string, unknown> {
  if (value instanceof Error) {
    throw new AppError(502, `SSLCommerz ${operation} request failed.`);
  }
  if (!isRecord(value)) {
    throw new AppError(502, `SSLCommerz returned an invalid ${operation} response.`);
  }
  return value;
}

function buildPackageInitData(payload: SslcommerzInitPayload): Record<string, unknown> {
  const address = payload.cus_add1;
  const city = payload.cus_city;

  // sslcommerz-lts mutates the object it receives and sends a fixed set of keys.
  // Derive the optional fields so the hosted checkout receives complete customer/shipping data.
  return {
    ...payload,
    productcategory: payload.productcategory ?? payload.product_category,
    cus_add2: payload.cus_add2 ?? address,
    cus_state: payload.cus_state ?? city,
    cus_fax: payload.cus_fax ?? payload.cus_phone,
    num_of_item: payload.num_of_item ?? 1,
    ship_name: payload.ship_name ?? payload.cus_name,
    ship_add1: payload.ship_add1 ?? address,
    ship_add2: payload.ship_add2 ?? address,
    ship_city: payload.ship_city ?? city,
    shipcity: payload.shipcity ?? city,
    ship_state: payload.ship_state ?? city,
    ship_postcode: payload.ship_postcode ?? payload.cus_postcode,
    ship_country: payload.ship_country ?? payload.cus_country,
  };
}

function buildValidationUrl(config: SslConfig, valId: string): string {
  const url = new URL(config.validationUrl ?? "");
  url.searchParams.set("val_id", valId);
  url.searchParams.set("store_id", config.storeId);
  url.searchParams.set("store_passwd", config.storePasswd);
  url.searchParams.set("v", "1");
  url.searchParams.set("format", "json");
  return url.toString();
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
  const config = getSslConfig();
  const client = createClient(config);
  const response = await client.init(
    buildPackageInitData(payload),
    config.initUrl ?? undefined,
    "POST",
  );

  return normalizeResponse(response, "initiation") as SslcommerzInitResponse;
}

export async function validateSslcommerzTransaction(params: {
  valId: string;
}): Promise<SslcommerzValidationResponse> {
  const config = getSslConfig();
  const client = createClient(config);
  const validationUrl = config.validationUrl
    ? buildValidationUrl(config, params.valId)
    : undefined;

  const response = await client.validate(
    { val_id: params.valId },
    validationUrl,
    "GET",
  );

  return normalizeResponse(response, "validation") as SslcommerzValidationResponse;
}

export function isSslcommerzValidStatus(status: unknown): boolean {
  if (typeof status !== "string") return false;
  const normalized = status.trim().toUpperCase();
  return normalized === "VALID" || normalized === "VALIDATED";
}
