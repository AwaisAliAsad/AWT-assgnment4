import { randomUUID } from 'node:crypto';

/** Short, human-quotable identifier, e.g. "SAL-7F3K2Q". */
export function shortId(prefix = '') {
  const body = randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return prefix ? `${prefix}-${body}` : body;
}

export { randomUUID as uuid };
