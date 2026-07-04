import { io, type Socket } from "socket.io-client";
import type { LocalIdentity } from "./storage.js";

export function createAppSocket(identity: LocalIdentity): Socket {
  return io({
    transports: ["websocket", "polling"],
    auth: {
      id: identity.id,
      name: identity.name,
      color: identity.color
    }
  });
}
