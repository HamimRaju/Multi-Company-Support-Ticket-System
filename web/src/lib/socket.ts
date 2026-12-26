"use client";

import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_BASE_URL, getToken } from "./api";

let socket: Socket | undefined;

/** Singleton Socket.IO client; token travels in the handshake auth field only. */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(API_BASE_URL, {
      auth: { token: getToken() ?? "" },
      transports: ["websocket", "polling"],
      reconnection: true,
    });
  }
  return socket;
}

/** Call on logout so a revoked/logged-out session stops receiving events. */
export function disconnectSocket() {
  socket?.disconnect();
  socket = undefined;
}

/** Tracks live connection state for banners/indicators. */
export function useSocketConnected() {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!getToken()) return;
    const s = getSocket();
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    s.on("connect", on);
    s.on("disconnect", off);
    s.on("connect_error", off);
    if (s.connected) setConnected(true);
    return () => {
      s.off("connect", on);
      s.off("disconnect", off);
      s.off("connect_error", off);
    };
  }, []);
  return connected;
}
