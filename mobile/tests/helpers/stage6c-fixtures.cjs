const path = require('node:path');
const { React, native, createRenderer, renderToStaticMarkup } = require('./render-ui.cjs');
const { load } = require('./load-typescript.cjs');
const root = path.resolve(__dirname, '../../src');
const { cosmetics, defaultAppearance } = load(path.join(root, 'features/student-profile/catalog.ts'));
const { palettes } = load(path.join(root, 'theme/palettes.ts'));
const fixtureName = 'Alexandra Rivera Santos'; // Public fictitious review fixture, never a live account.
function shopFixture() {
  return { balance: 50, equippedTheme: null, equippedSound: null, soundEffectsEnabled: true, appearance: { ...defaultAppearance },
    items: cosmetics.map((item, index) => ({ ...item, id: String(1001 + index), description: 'An original LearnDO design.', price: item.kind === 'nameDesign' ? 150 : item.kind === 'nameplate' ? 250 : item.kind === 'profileBall' ? 450 : item.kind === 'banner' ? 650 : [0, 200, 300, 400][index - 12], isDefault: item.code === 'stress_slime', isActive: true, owned: item.code === 'stress_slime', equipped: item.code === 'stress_slime' })) };
}
function profileFixture() {
  return { name: fixtureName, localDate: '2026-11-05', serverNow: '2026-11-05T05:00:00Z', appearance: { ...defaultAppearance },
    streak: { current: 1, longest: 4, restoresRemaining: 3, restoreMonth: '2026-11-01', restorableDates: ['2026-11-04'] }, notice: null,
    badges: [
      { id: 1, code: 'badge_learner', name: 'Learner', description: 'Your free default badge.', category: 'Default', requiredCount: 0, progress: 0, isDefault: true, claimed: true, eligible: true, canClaim: false, equipped: true },
      { id: 2, code: 'badge_streak_3', name: 'Three-day streak', description: 'Reach three current streak days.', category: 'Streak', requiredCount: 3, progress: 1, isDefault: false, claimed: false, eligible: false, canClaim: false, equipped: false },
    ] };
}
function fixtureRenderer({ category = 'profile', theme = 'theme_classic_blue', shop = shopFixture(), profile = profileFixture(), profileError = null, width = 390, modules = {} } = {}) {
  const state = { data: profileError ? null : profile, busy: false, error: profileError, notice: null };
  return createRenderer({ modules: {
    'expo-router': { useFocusEffect() {}, useLocalSearchParams: () => ({ category }), useRouter: () => ({ push() {}, back() {}, navigate() {} }) },
    'react-native': { ...native, useWindowDimensions: () => ({ width, height: 844, scale: 3, fontScale: 1 }), Switch: native.View },
    'react-native-safe-area-context': { SafeAreaView: native.View }, 'expo-status-bar': { StatusBar: () => null }, ...modules,
  }, files: {
    [path.join(root, 'theme/presentation.tsx')]: { useAppTheme: () => palettes[theme] },
    [path.join(root, 'features/auth/config.ts')]: { authBaseUrl: 'https://example.invalid' },
    [path.join(root, 'features/auth/provider.tsx')]: { authenticatedRequest: f => f('fixture-token'), useAuth: () => ({ state: { user: { fullName: fixtureName, timeZoneId: 'Asia/Manila' } } }) },
    [path.join(root, 'features/student-features/provider.tsx')]: { useStudentFeatures: () => ({ shop: { data: shop, busy: false, error: null, notice: null, refresh() {}, change() { throw Error('Render fixture cannot mutate accounts'); } } }) },
    [path.join(root, 'features/shop/audio-player-provider.tsx')]: { useCompletionAudio: () => ({ preview() {}, stop() {}, error: null }) },
    // SSR cannot run refresh effects; inject only the remote reader state, keeping the actual Profile JSX.
    [path.join(root, 'features/student-features/remote-store.ts')]: { createRemoteStore: () => ({ getState: () => state, refresh() {}, activate() {}, dispose() {}, subscribe() {}, change() { throw Error('Render fixture cannot mutate accounts'); } }) },
  } });
}
function renderScreen(renderer, file, name, props = {}) { return renderToStaticMarkup(React.createElement(renderer.loadComponent(path.join(root, file))[name], props)); }
module.exports = { fixtureRenderer, shopFixture, profileFixture, fixtureName, renderScreen, root, React, renderToStaticMarkup };
