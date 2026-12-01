import { demoStorage } from '../../data/demo-storage';
import { createDemoFocusRepository } from './repository';

export const demoFocusRepository = createDemoFocusRepository(demoStorage);
