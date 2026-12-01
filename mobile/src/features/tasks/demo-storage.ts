import { demoStorage } from '../../data/demo-storage';
import { createDemoTaskRepository } from './repository';

// Swap this adapter for an authenticated API repository later; the UI contract stays the same.
export const demoTaskRepository = createDemoTaskRepository(demoStorage);
