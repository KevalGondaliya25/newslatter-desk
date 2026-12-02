import { config } from '../config.js';
import { localStore } from './localStore.js';
import { googleStore } from './googleStore.js';

export const store = config.storage === 'google' ? googleStore : localStore;
