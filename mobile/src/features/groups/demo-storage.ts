import { demoStorage } from '../../data/demo-storage';
import { createGroupsRepository } from './repository';
export const demoGroupsRepository = createGroupsRepository(demoStorage);
