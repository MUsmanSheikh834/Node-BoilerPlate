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

// ---------------------------------------------------------------------------
// Module manifest (modules/<name>/module.js). Validated at boot by core/modules/manifest.js.
// ---------------------------------------------------------------------------

/** A DI registration: the file path alone (factory = `create<DiName>` export) or an explicit factory export. */
export type ModuleProvide = string | { file: string; factory?: string };

export interface ModuleRoutes {
  /** Fastify plugin file, relative to the module folder (default './routes.js'). */
  file?: string;
  /** Mount prefix (default '/api/v1/<name>'). */
  prefix?: string;
  /** Swagger tag (default: the module name). */
  meta?: { tag?: string; description?: string };
}

/** The manifest a module exports from modules/<name>/module.js. */
export interface ModuleManifest {
  /** kebab-case; must equal the folder name. */
  name: string;
  /** Names of other registered modules that must load first. */
  dependsOn?: string[];
  /**
   * DI name -> file. The DI-name suffix (Strategy / Repository / Service / Mediator) decides the load layer;
   * any other name loads with the services.
   */
  provides?: Record<string, ModuleProvide>;
  routes?: ModuleRoutes;
  /** Exact registered route URLs that skip authentication (merged into the auth hook). */
  publicRoutes?: string[];
  /** Folder of sequelize-cli style migrations, e.g. './migrations'. */
  migrations?: string;
  /** Folder of model files (`(sequelize) => Model`, optional `.associate` / `.dependsOn`), e.g. './models'. */
  models?: string;
  /** Called once after every dependency is loaded. */
  subscribe?: (events: EventBus, container: any) => void;
  /** File exporting the notification types this module sends. */
  notificationTypes?: string;
}

export interface EventBus {
  /** Returns an unsubscribe function. */
  on(event: string, handler: (payload: any, event: string) => any): () => void;
  /** Handlers run async and isolated; resolves once every handler settled and never rejects. */
  emit(event: string, payload?: any): Promise<void>;
  /** Emits after the transaction commits (immediately when there is no transaction). */
  emitAfterCommit(transaction: any, event: string, payload?: any): void;
}
