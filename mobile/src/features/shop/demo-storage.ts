import { demoStorage } from '../../data/demo-storage';
import { createDemoShopRepository } from './repository';

export const demoShopRepository = createDemoShopRepository(demoStorage);
