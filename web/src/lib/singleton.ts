import { RingBookStore } from "./store";

const globalForRingBook = globalThis as unknown as { __ringBookStore?: RingBookStore };

export function getStore(): RingBookStore {
  if (!globalForRingBook.__ringBookStore) {
    globalForRingBook.__ringBookStore = new RingBookStore("/tmp/ringbook-store.json");
  }
  return globalForRingBook.__ringBookStore;
}
