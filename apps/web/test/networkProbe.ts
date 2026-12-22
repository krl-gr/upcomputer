// A server that nothing may reach, for tests that must prove a page stays offline. It counts
// connections as well as requests, since a connection alone already tells the outside something.
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Vitest browser commands run in plain Node, outside any Effect runtime.
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import type { BrowserCommand } from "vite-plus/test/node";

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    /** Starts the probe and returns its port. */
    openNetworkProbe: () => Promise<number>;
    /** What reached the probe so far. */
    readNetworkProbe: (port: number) => Promise<NetworkProbeHits>;
    closeNetworkProbe: (port: number) => Promise<void>;
  }
}

export interface NetworkProbeHits {
  readonly connections: number;
  readonly requests: ReadonlyArray<string>;
}

const probes = new Map<number, { server: NodeHttp.Server; connections: number; urls: string[] }>();

const openNetworkProbe: BrowserCommand<[]> = async () => {
  const server = NodeHttp.createServer((request, response) => {
    probe.urls.push(request.url ?? "");
    response.writeHead(204, { "access-control-allow-origin": "*" }).end();
  });
  const probe = { server, connections: 0, urls: [] as string[] };
  server.on("connection", () => {
    probe.connections += 1;
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as NodeNet.AddressInfo;
  probes.set(port, probe);
  return port;
};

const readNetworkProbe: BrowserCommand<[port: number]> = (_context, port) => {
  const probe = probes.get(port);
  return { connections: probe?.connections ?? 0, requests: probe?.urls ?? [] };
};

const closeNetworkProbe: BrowserCommand<[port: number]> = async (_context, port) => {
  const probe = probes.get(port);
  probes.delete(port);
  probe?.server.closeAllConnections();
  await new Promise((resolve) => (probe ? probe.server.close(resolve) : resolve(undefined)));
};

export const networkProbeCommands = { openNetworkProbe, readNetworkProbe, closeNetworkProbe };
