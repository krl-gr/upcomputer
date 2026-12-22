// A server that nothing may reach, for tests that must prove a page stays offline. It counts
// connections as well as requests, since a connection alone already tells the outside something,
// and the UDP packets that WebRTC sends.
import * as NodeDgram from "node:dgram";
// oxlint-disable-next-line effecttsgo/node-builtin-import -- Vitest browser commands run in plain Node, outside any Effect runtime.
import * as NodeHttp from "node:http";
import type * as NodeNet from "node:net";
import type { BrowserCommand } from "vite-plus/test/node";

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    /** Starts the probe. The TCP port names it in the other commands. */
    openNetworkProbe: () => Promise<{ readonly port: number; readonly udpPort: number }>;
    /** What reached the probe so far. */
    readNetworkProbe: (port: number) => Promise<NetworkProbeHits>;
    closeNetworkProbe: (port: number) => Promise<void>;
  }
}

export interface NetworkProbeHits {
  readonly connections: number;
  readonly packets: number;
  readonly requests: ReadonlyArray<string>;
}

interface Probe {
  readonly server: NodeHttp.Server;
  readonly socket: NodeDgram.Socket;
  connections: number;
  packets: number;
  readonly urls: string[];
}

const probes = new Map<number, Probe>();

const openNetworkProbe: BrowserCommand<[]> = async () => {
  const server = NodeHttp.createServer((request, response) => {
    probe.urls.push(request.url ?? "");
    response.writeHead(204, { "access-control-allow-origin": "*" }).end();
  });
  const socket = NodeDgram.createSocket("udp4");
  const probe: Probe = { server, socket, connections: 0, packets: 0, urls: [] };
  server.on("connection", () => {
    probe.connections += 1;
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as NodeNet.AddressInfo;
  socket.on("message", () => {
    probe.packets += 1;
  });
  await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
  probes.set(port, probe);
  return { port, udpPort: socket.address().port };
};

const readNetworkProbe: BrowserCommand<[port: number]> = (_context, port) => {
  const probe = probes.get(port);
  return {
    connections: probe?.connections ?? 0,
    packets: probe?.packets ?? 0,
    requests: probe?.urls ?? [],
  };
};

const closeNetworkProbe: BrowserCommand<[port: number]> = async (_context, port) => {
  const probe = probes.get(port);
  probes.delete(port);
  probe?.socket.close();
  probe?.server.closeAllConnections();
  await new Promise((resolve) => (probe ? probe.server.close(resolve) : resolve(undefined)));
};

export const networkProbeCommands = { openNetworkProbe, readNetworkProbe, closeNetworkProbe };
