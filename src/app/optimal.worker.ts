import { findOptimal, type OptimalRequest } from './optimal';

self.onmessage = (e: MessageEvent<{ id: number; req: OptimalRequest }>) => {
  const { id, req } = e.data;
  try {
    self.postMessage({ id, result: findOptimal(req) });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
