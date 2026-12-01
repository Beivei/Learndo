import { demoStorage } from '../../data/demo-storage';
import { createDemoScheduleRepository } from './repository';

export const demoScheduleRepository = createDemoScheduleRepository(demoStorage);
