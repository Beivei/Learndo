const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { React, native, createRenderer, renderToStaticMarkup } = require('./helpers/render-ui.cjs');
const folder = path.resolve(__dirname, '../src/features/auth');
function render(name, auth, props = {}) {
  const renderer = createRenderer({ files: { [path.join(folder, 'provider.tsx')]: { useAuth: () => auth } },
    modules: { 'expo-router': { useFocusEffect() {}, router: { push() {}, replace() {} } }, 'expo-status-bar': { StatusBar: () => null },
      'react-native-safe-area-context': { SafeAreaView: native.View } } });
  const module = renderer.loadComponent(path.join(folder, name + '.tsx'));
  const Component = module[Object.keys(module)[0]];
  return renderToStaticMarkup(React.createElement(Component, props));
}
const state = { stage: 'signedOut', user: null, busy: false, error: null };
test('rendered sign in has email/password labels, visibility control and recovery action', () => {
  const html = render('sign-in-screen', { state, notice: null, session: {} });
  for (const label of ['Welcome back', 'Email', 'Password', 'Show Password', 'Forgot password?', 'Create an account']) assert.ok(html.includes(label), label);
});
test('rendered signup keeps Username and contextual password feedback', () => {
  const html = render('sign-up-screen', { setRegistration() {} });
  for (const label of ['Create Account', 'Username', 'Email', 'Create account']) assert.ok(html.includes(label), label);
});
test('direct recovery navigation cannot display password inputs without a verified ticket', () => {
  const html = render('code-screen', { recovery: { stage: 'idle' }, recoveryFlow: {} }, { recovery: true });
  assert.ok(html.includes('Verify your code before setting a new password.'));
  assert.ok(html.includes('Request a reset code')); assert.ok(!html.includes('Confirm new password'));
});

test('rendered account uses /me identity and links the actual connected study space and Profile', () => {
  const html = render('account-screen', { state: { ...state, stage: 'ready', user: { fullName: 'Actual Student', email: 'actual@example.invalid', timeZoneId: 'Asia/Manila' } }, session: {} });
  assert.ok(html.includes('Actual Student')); assert.ok(html.includes('actual@example.invalid'));
  assert.ok(html.includes('saved to this account')); assert.ok(html.includes('Open Profile')); assert.ok(html.includes('Open Home'));
  assert.equal(html.includes('6000'), false); assert.equal(html.includes('Demo Points'), false);
});
