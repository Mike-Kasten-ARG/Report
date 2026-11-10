/** Client-safe auth error. Do not import sessionTenant / auth.ts from client modules. */

export class TenantAuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "TenantAuthError";
  }
}
