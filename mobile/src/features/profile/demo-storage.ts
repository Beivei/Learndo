import { demoStorage } from '../../data/demo-storage';
import { createPreferencesRepository } from './preferences-repository';
export const demoPreferencesRepository = createPreferencesRepository(demoStorage);
