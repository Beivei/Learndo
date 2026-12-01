import * as SecureStore from 'expo-secure-store';
import type { SessionStorage } from './session';
const KEY = 'learndo.student.session.v1';
const options: SecureStore.SecureStoreOptions = { keychainService: 'learndo.student.authentication',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
export const secureSession: SessionStorage = {
  get: () => SecureStore.getItemAsync(KEY, options),
  set: token => SecureStore.setItemAsync(KEY, token, options),
  remove: () => SecureStore.deleteItemAsync(KEY, options),
};
