import { AsyncLocalStorage } from 'node:async_hooks';

export const healthBudget = new AsyncLocalStorage<{ used: number; limit: number }>();
