// A six-digit code stays transient in the existing screen state; never log or store it.
export function verificationDigits(value: string) { return value.replace(/[^0-9]/g, '').slice(0, 6); }

