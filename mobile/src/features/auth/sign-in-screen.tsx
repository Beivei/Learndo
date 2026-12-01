import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { SignInView, SESSION_ENDED_MESSAGE } from './sign-in-view';
import type { SignInFieldErrors } from './sign-in-view';
import { useAuth } from './provider';
import { emailFieldError } from './validation';

export function SignInScreen() {
  const { state, session, notice, setNotice } = useAuth();
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [errors, setErrors] = useState<SignInFieldErrors>({ email: null, password: null });
  const submitting = useRef(false), validated = useRef(false);
  const [serverErrorVisible, setServerErrorVisible] = useState(true);
  async function submit() {
    if (state.busy || submitting.current) return;
    // Same existing rules; collect both results for the approved inline presentation.
    const next = { email: emailFieldError(email), password: !password ? 'Enter your password.' : null };
    validated.current = true; setErrors(next); setServerErrorVisible(true);
    if (next.email || next.password) return;
    setNotice(null);
    const pending = password; setPassword(''); // Never retain a password after submission.
    submitting.current = true;
    try { await session.login(email, pending); }
    finally { submitting.current = false; }
  }
  function editEmail(value: string) {
    if (state.busy || submitting.current) return;
    setEmail(value); setServerErrorVisible(false);
    if (validated.current) setErrors(previous => ({ ...previous, email: emailFieldError(value) }));
  }
  function editPassword(value: string) {
    if (state.busy || submitting.current) return;
    setPassword(value); setServerErrorVisible(false);
    if (validated.current) setErrors(previous => ({ ...previous, password: value ? null : 'Enter your password.' }));
  }
  return <SignInView email={email} password={password} errors={errors} busy={state.busy}
    message={errors.email || errors.password || !serverErrorVisible && state.error !== SESSION_ENDED_MESSAGE ? null : state.error} notice={notice}
    onDismissNotice={() => setNotice(null)} onEmail={editEmail} onPassword={editPassword}
    onSubmit={() => void submit()} onForgot={() => router.push('/(auth)/forgot-password')}
    onCreate={() => router.push('/(auth)/sign-up')} />;
}
