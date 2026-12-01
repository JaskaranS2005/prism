export const httpServerLimits = {
  requestTimeout: 120_000,
  headersTimeout: 10_000,
  keepAliveTimeout: 5_000,
  maxRequestsPerSocket: 1_000,
} as const;

export const shutdownTimeoutMs = 10_000;

type ConfigurableHttpServer = {
  requestTimeout: number;
  headersTimeout: number;
  keepAliveTimeout: number;
  maxRequestsPerSocket: number | null;
};

export function configureHttpServer<T extends ConfigurableHttpServer>(server: T) {
  Object.assign(server, httpServerLimits);
  return server;
}
