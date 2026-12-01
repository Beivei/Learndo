// Client feedback only; the server remains authoritative and normalizes before hashing.
export function emailError(value: string) {
  return !value || value.length > 255 || value !== value.trim() || /[^\x21-\x7e]/.test(value)
    || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? 'Enter a valid email address without surrounding spaces.' : null;
}
export function passwordError(value: string) {
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = value.charCodeAt(++i); if (!(next >= 0xdc00 && next <= 0xdfff)) return 'The password contains invalid text.';
    } else if (c >= 0xdc00 && c <= 0xdfff) return 'The password contains invalid text.';
  }
  const count = Array.from(value.normalize('NFC')).length;
  return count < 15 ? 'Use at least 15 characters. Spaces and passphrases are welcome.'
    : count > 128 ? 'Use no more than 128 characters.' : null;
}
export function codeError(value: string) { return /^\d{6}$/.test(value) ? null : 'Enter the six-digit email code.'; }
export function remainingSeconds(until: number, now = Date.now()) { return Math.max(0, Math.ceil((until - now) / 1000)); }

// Approved field copy only; the original validation policy and normalization remain authoritative.
export function emailFieldError(value: string) {
  return emailError(value) ? value.length === 0 ? 'Enter your email address.' : 'Enter a valid email address.' : null;
}
export function passwordFieldError(value: string) {
  const error = passwordError(value);
  return error === 'Use at least 15 characters. Spaces and passphrases are welcome.' ? 'Password must be at least 15 characters.'
    : error === 'Use no more than 128 characters.' ? 'Password must not exceed 128 characters.' : error;
}
export function fullNameError(value: string) {
  return !value.trim() || Array.from(value.trim()).length > 150 ? 'Enter your username (up to 150 characters).' : null;
}
