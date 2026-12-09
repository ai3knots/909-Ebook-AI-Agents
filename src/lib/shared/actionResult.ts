/**
 * Standard Server Action & service result helpers + safe plain-object serialization.
 */

export type ActionSuccess<T extends object = object> = {
  success: true;
} & T;

export interface ActionFailure {
  success: false;
  error: string;
}

export type ActionResult<T extends object = object> =
  | ActionSuccess<T>
  | ActionFailure;

/** Extracts a safe human-readable error message from any thrown value. */
export function getErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err.trim() || fallback;
  if (err instanceof Error) return err.message || fallback;
  if (typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string') {
    return (err as any).message || fallback;
  }
  return fallback;
}

/** Creates a typed success response for Server Actions and services. */
export function ok<T extends object = object>(data?: T): ActionSuccess<T> {
  return { success: true, ...(data || ({} as T)) };
}

/** Creates a typed failure response from any unknown error. */
export function fail(err: unknown, fallback = 'Operation failed.'): ActionFailure {
  return { success: false, error: getErrorMessage(err, fallback) };
}

/**
 * Converts Mongoose documents / ObjectIds / Dates into plain JSON-safe objects
 * for passing from Server Components / Server Actions to Client Components.
 */
export function serializeDoc<T = any>(doc: unknown): T {
  if (doc === null || doc === undefined) return doc as T;
  return JSON.parse(JSON.stringify(doc)) as T;
}
