import { useRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { RegistrationBack, RegistrationButton, RegistrationField, RegistrationFrame, RegistrationHeading, RegistrationMessage } from './registration-ui';

export interface SignUpErrors { name: string | null; email: string | null; password: string | null }
export interface SignUpViewProps {
  name: string; email: string; password: string; errors: SignUpErrors; busy: boolean;
  message: string | null; uncertain: boolean;
  onName(value: string): void; onEmail(value: string): void; onPassword(value: string): void;
  onSubmit(): void; onBack(): void;
}
export function SignUpView(p: SignUpViewProps) {
  const emailRef = useRef<TextInput>(null), passwordRef = useRef<TextInput>(null);
  return <RegistrationFrame id="signup-screen">
    <RegistrationHeading title="Create Account">Use your email to get started. We’ll send a verification code.</RegistrationHeading>
    <View style={styles.form} testID="signup-form">
      {p.message && <View style={styles.banner}><RegistrationMessage id={p.uncertain ? 'signup-uncertain' : 'signup-failure'} info={p.uncertain}
        message={p.uncertain ? p.message + ' Registration was not confirmed. Do not submit repeatedly.' : p.message} /></View>}
      <View style={styles.fields}>
        <RegistrationField kind="name" value={p.name} error={p.errors.name} busy={p.busy} onChangeText={p.onName} onSubmitEditing={() => { if (!p.busy) emailRef.current?.focus(); }} />
        <RegistrationField kind="email" value={p.email} error={p.errors.email} busy={p.busy} onChangeText={p.onEmail} inputRef={emailRef} onSubmitEditing={() => { if (!p.busy) passwordRef.current?.focus(); }} />
        <RegistrationField kind="password" value={p.password} error={p.errors.password} busy={p.busy} onChangeText={p.onPassword} inputRef={passwordRef} onSubmitEditing={p.onSubmit} />
      </View>
      <View style={styles.submit}><RegistrationButton id="signup-submit" label="Create account" busyLabel="Creating account" busy={p.busy} onPress={p.onSubmit} /></View>
      <RegistrationBack id="signup-back" label="Back to sign in" disabled={p.busy} onPress={p.onBack} />
    </View>
  </RegistrationFrame>;
}
const styles = StyleSheet.create({ form: { marginTop: 32 }, fields: { gap: 16 }, banner: { marginBottom: 24 }, submit: { marginTop: 24 } });
