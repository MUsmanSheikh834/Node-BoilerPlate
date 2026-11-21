// Shared contracts for the transport-agnostic mediator layer (see src/mediators/README.md).
// Use from JS with: /** @type {import('../../types/contracts').Actor} */  (or @param {Actor}).

/** Authenticated caller, or null for public requests. */
export type Actor = { id: string; role: string } | null;

/** Everything a transport (HTTP, gRPC, socket) hands to a mediator method. */
export interface MediatorInput {
  params?: Record<string, any>;
  query?: Record<string, any>;
  body?: Record<string, any>;
}

/** Per-call extras (e.g. the jwt signer for login/refresh). */
export interface MediatorContext {
  jwt?: { sign(payload: object, options?: object): Promise<string> | string; [k: string]: any };
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Standard mediator response. */
export interface Envelope<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  pagination?: Pagination;
  [extra: string]: any;
}
