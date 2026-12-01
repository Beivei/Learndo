import { RegistrationCodeScreen } from './registration-code-screen';
import { SetPasswordScreen } from './set-password-screen';
// Registration is unchanged. Recovery uses its independently guarded password screen.
export function CodeScreen({ recovery = false }: { recovery?: boolean }) {
  return recovery ? <SetPasswordScreen /> : <RegistrationCodeScreen />;
}
