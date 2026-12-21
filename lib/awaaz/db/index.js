/**
 * Store factory. The Next.js port always uses the JSON driver: node:sqlite
 * is not available on every serverless runtime.
 */
import config from '../config.js';
import { createJsonStore } from './jsonStore.js';

let store;
/** One store per server instance, shared by all Route Handlers. */
export function getStore() {
  if (!store) store = createJsonStore({ file: config.store.jsonFile });
  return store;
}

export default getStore;
