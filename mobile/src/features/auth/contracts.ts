export interface AccountProfile { id: number; email: string; fullName: string; timeZoneId: string }
export interface CodeReceipt { requestToken: string; generation: number; expiresInSeconds: number; message: string }
export interface LoginResponse { token: string; idleExpiresAt: string; absoluteExpiresAt: string; user: AccountProfile }
export interface CodeRequest { email: string; requestToken: string; generation: number }
export interface RecoveryGrantReceipt { recoveryToken: string; serverNow: string; expiresAt: string }
export interface VerifiedResetRequest extends CodeRequest { recoveryToken: string; newPassword: string; confirmNewPassword: string }
export interface AuthApi {
  register(fullName: string, email: string, password: string): Promise<CodeReceipt>;
  verify(request: CodeRequest & { code: string }): Promise<AccountProfile>;
  resend(request: CodeRequest, recovery: boolean): Promise<CodeReceipt>;
  forgot(email: string): Promise<CodeReceipt>;
  verifyRecovery(request: CodeRequest & { code: string }): Promise<RecoveryGrantReceipt>;
  resetVerified(request: VerifiedResetRequest): Promise<void>;
  login(email: string, password: string): Promise<LoginResponse>;
  me(token: string): Promise<AccountProfile>;
  logout(token: string): Promise<void>;
}
export class AuthError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 0, public readonly retryAfter = 0) {
    super(message); this.name = 'AuthError';
  }
}
export function safeAuthMessage(error: unknown) {
  return error instanceof AuthError ? error.message : 'The action could not be completed. Please try again.';
}
export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && /^ld1_[A-Za-z0-9_-]{43}$/.test(value);
}
