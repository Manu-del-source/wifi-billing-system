import { Server as HttpServer } from "http";
import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AuthTokenPayload } from "../middleware/auth";
import { logger } from "../utils/logger";

let io: Server | undefined;

export function initSockets(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.corsOrigins, credentials: true },
  });

  io.use((socket: Socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error("Missing auth token"));
      const payload = jwt.verify(token, env.jwt.accessSecret) as AuthTokenPayload;
      socket.data.auth = payload;
      next();
    } catch {
      next(new Error("Invalid auth token"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const auth = socket.data.auth as AuthTokenPayload;
    // Room-per-tenant keeps real-time events (payments, sessions, alerts)
    // isolated between ISPs on the same platform.
    if (auth.tenantId) socket.join(`tenant:${auth.tenantId}`);
    socket.join(`user:${auth.userId}`);

    logger.info("Socket connected", { userId: auth.userId, tenantId: auth.tenantId });

    socket.on("disconnect", () => {
      logger.info("Socket disconnected", { userId: auth.userId });
    });
  });

  return io;
}

export function getIo(): Server | undefined {
  return io;
}
