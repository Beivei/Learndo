const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Real React/JSX with native-host adapters. Style data is observable, not native geometry.
// File/module overrides supply controlled reader states; they do not exercise hook effects.
function flattenStyle(style) {
  if (typeof style === 'function') return flattenStyle(style({ pressed: false }));
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return style && typeof style === 'object' ? style : {};
}
function host(name, tag = 'div') {
  return function NativeHost({ children, style, contentContainerStyle, horizontal, testID, accessibilityRole, accessibilityState, accessibilityLabel, accessibilityLiveRegion, disabled }) {
    const body = typeof children === 'function' ? children({ pressed: false }) : children;
    return React.createElement(tag, { 'data-native': name, 'data-testid': testID, 'data-horizontal': horizontal || undefined,
      'data-style': style ? JSON.stringify(flattenStyle(style)) : undefined,
      role: accessibilityRole === 'alert' ? 'alert' : undefined, 'aria-label': accessibilityLabel,
      'aria-selected': accessibilityState?.selected,
      'aria-live': accessibilityLiveRegion, disabled: tag === 'button' ? disabled : undefined },
    contentContainerStyle ? React.createElement('div', { 'data-native': 'ScrollContent', 'data-style': JSON.stringify(flattenStyle(contentContainerStyle)) }, body) : body);
  };
}
const native = {
  View: host('View'), Text: host('Text', 'span'), Pressable: host('Pressable', 'button'),
  Image: host('Image'), Switch: host('Switch', 'input'),
  ScrollView: host('ScrollView', 'section'), RefreshControl: host('RefreshControl'), ActivityIndicator: host('ActivityIndicator', 'span'),
  TextInput: host('TextInput', 'input'), KeyboardAvoidingView: host('KeyboardAvoidingView'),
  StyleSheet: { create: value => value, hairlineWidth: 1 },
  Platform: { OS: 'android' }, Keyboard: { dismiss() {} }, Alert: { alert() {} },
  AppState: { currentState: 'active', addEventListener() { return { remove() {} }; } },
  AccessibilityInfo: { getRecommendedTimeoutMillis: async milliseconds => milliseconds },
  // Fixture dimensions/first animation pose only, not native layout or motion evidence.
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  Easing: { linear: value => value },
};
native.Animated = { View: native.View, Text: native.Text, Image: native.Image, Value: class {
  constructor(value) { this.value = value; }
  interpolate({ outputRange }) { return outputRange[0]; }
  setValue(value) { this.value = value; }
  stopAnimation() {}
} };
native.Modal = ({ visible, children }) => visible ? React.createElement(native.View, null, children) : null;
native.FlatList = ({ data, renderItem, ListHeaderComponent, ListEmptyComponent, keyExtractor, ...props }) => {
  const element = value => typeof value === 'function' ? React.createElement(value) : value;
  return React.createElement(host('FlatList', 'section'), props, element(ListHeaderComponent),
    data.length ? data.map((item, index) => React.createElement(React.Fragment, { key: keyExtractor ? keyExtractor(item, index) : index }, renderItem({ item, index })))
      : element(ListEmptyComponent));
};
function createRenderer({ files = {}, modules = {} } = {}) {
  const cache = new Map();
  const overrides = new Map(Object.entries(files).map(([filename, value]) => [path.resolve(filename).toLowerCase(), value]));
  function loadComponent(filename) {
    const override = overrides.get(path.resolve(filename).toLowerCase());
    if (override) return override;
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} }; cache.set(filename, module);
    if (filename.endsWith('.json')) return JSON.parse(fs.readFileSync(filename, 'utf8'));
    if (/\.(png|wav)$/.test(filename)) return { fixtureAsset: path.basename(filename) };
    const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } }).outputText;
    function localRequire(name) {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name === 'react-native') return native;
      // Native modules have no SSR implementation. Import adapters fail if playback/storage is actually attempted.
      if (name === 'expo-asset') return { Asset: { fromModule() { throw Error('Native asset loading requires Android acceptance.'); } } };
      if (name === 'expo-audio') return { createAudioPlayer() { throw Error('Native audio requires Android acceptance.'); }, setAudioModeAsync() { throw Error('Native audio requires Android acceptance.'); } };
      if (name === '@react-native-async-storage/async-storage') return { getItem() { throw Error('Native storage requires an explicit test adapter.'); }, setItem() { throw Error('Native storage requires an explicit test adapter.'); } };
      // Closed in SSR fixtures; real-phone tests exercise the actual native picker dialog.
      if (name === '@react-native-community/datetimepicker') return () => null;
      if (name === '@expo/vector-icons/Ionicons') return ({ size = 20 }) => React.createElement('span', { 'aria-hidden': true, 'data-icon-fixture': true, style: { width: size, height: size, display: 'inline-block', flexShrink: 0 } });
      if (!name.startsWith('.')) return require(name);
      const base = path.resolve(path.dirname(filename), name);
      const resolved = [base + '.ts', base + '.tsx', base].find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
      if (!resolved) throw Error('Cannot load test component import ' + name);
      return loadComponent(resolved);
    }
    new Function('require', 'module', 'exports', output)(localRequire, module, module.exports);
    return module.exports;
  }
  return { loadComponent };
}
const { loadComponent } = createRenderer();
module.exports = { React, native, flattenStyle, createRenderer, loadComponent, renderToStaticMarkup };
