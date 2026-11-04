/**
 * The person a request is for, so that every change keeps their name without passing it
 * through every action.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const now = new AsyncLocalStorage<string>();

export const asPerson = <T>(name: string | null, fn: () => T): T => (name ? now.run(name, fn) : fn());
export const personNow = (): string | null => now.getStore() ?? null;
