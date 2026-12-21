declare module "sslcommerz-lts" {
  interface SslCommerzPaymentInstance {
    init(data: Record<string, unknown>, url?: string | false, method?: string): Promise<unknown>;
    validate(data: { val_id: string }, url?: string | false, method?: string): Promise<unknown>;
  }

  class SSLCommerzPayment implements SslCommerzPaymentInstance {
    constructor(storeId: string, storePassword: string, live?: boolean);
    init(data: Record<string, unknown>, url?: string | false, method?: string): Promise<unknown>;
    validate(data: { val_id: string }, url?: string | false, method?: string): Promise<unknown>;
  }

  export = SSLCommerzPayment;
}
