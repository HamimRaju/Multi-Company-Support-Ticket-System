import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { toCurrentUser, type CurrentUser } from '../auth/current-user.type';
import { PrismaService } from '../prisma/prisma.service';

const publicRoom = (companyId: number, ticketId: number) =>
  `company:${companyId}:ticket:${ticketId}:public`;
const staffRoom = (companyId: number, ticketId: number) =>
  `company:${companyId}:ticket:${ticketId}:staff`;

const isStaff = (role: string) => role === 'AGENT' || role === 'ADMIN';

/**
 * Socket.IO gateway on the same Nest server. The token is verified from the
 * handshake `auth` field (never the URL query), the DB row is re-read on
 * connect/subscribe/delivery, rooms are server-derived, and only small
 * `{ ticketId }` invalidation events are ever emitted — after REST commit.
 */
@WebSocketGateway({
  cors: {
    origin: process.env.APP_ORIGIN ?? 'http://localhost:3000',
    credentials: true,
  },
})
export class TicketsGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly logger = new Logger(TicketsGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async resolveDbUser(userId: number): Promise<CurrentUser | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        companyId: true,
        name: true,
        email: true,
        role: true,
        active: true,
      },
    });
    if (!user || !user.active) return null;
    return toCurrentUser(user);
  }

  private async ticketScopeAllows(user: CurrentUser, ticketId: number): Promise<boolean> {
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        id: ticketId,
        companyId: user.companyId,
        ...(user.role === 'CUSTOMER' ? { customerId: user.id } : {}),
      },
      select: { id: true },
    });
    return ticket !== null;
  }

  /** Fresh DB identity for a connected socket; disconnects it when revoked. */
  private async freshSocketUser(client: {
    data: { user?: CurrentUser };
    disconnect: (close?: boolean) => unknown;
  }): Promise<CurrentUser | null> {
    const userId = client.data.user?.id;
    if (typeof userId !== 'number') return null;
    const user = await this.resolveDbUser(userId);
    if (!user) {
      client.disconnect(true);
      return null;
    }
    client.data.user = user;
    return user;
  }

  /**
   * Namespace middleware runs BEFORE the client sees `connect`, so identity is
   * reliably set (and bad tokens are rejected with connect_error) with no race.
   * Token comes from handshake auth only — never the URL query string.
   */
  afterInit(server: Server) {
    server.use(async (socket, next) => {
      try {
        const origin = socket.handshake.headers.origin;
        const expected =
          this.config.get<string>('APP_ORIGIN') ?? 'http://localhost:3000';
        if (origin && origin !== expected) throw new Error('bad origin');
        const token = socket.handshake.auth?.token;
        if (typeof token !== 'string' || !token) throw new Error('missing token');
        const payload = await this.jwt.verifyAsync<{ sub?: unknown }>(token);
        const userId =
          typeof payload.sub === 'number' ? payload.sub : Number(payload.sub);
        if (!Number.isInteger(userId)) throw new Error('bad sub');
        const user = await this.resolveDbUser(userId);
        if (!user) throw new Error('inactive user');
        socket.data.user = user;
        next();
      } catch (error) {
        next(error instanceof Error ? error : new Error('unauthorized'));
      }
    });
  }

  handleDisconnect(client: Socket) {
    // Rooms are cleaned up by Socket.IO automatically on disconnect.
    void client;
  }

  @SubscribeMessage('subscribe:ticket')
  async onSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { ticketId?: unknown },
  ) {
    const user = await this.freshSocketUser(client);
    const ticketId =
      typeof body?.ticketId === 'number'
        ? body.ticketId
        : Number(body?.ticketId);
    if (!user || !Number.isInteger(ticketId) || ticketId < 1) {
      return { ok: false, error: 'denied' };
    }
    if (!(await this.ticketScopeAllows(user, ticketId))) {
      return { ok: false, error: 'denied' };
    }
    await client.join(publicRoom(user.companyId, ticketId));
    if (isStaff(user.role)) {
      await client.join(staffRoom(user.companyId, ticketId));
    }
    this.logger.log(`user ${user.id} subscribed to ticket ${ticketId}`);
    return { ok: true };
  }

  @SubscribeMessage('unsubscribe:ticket')
  async onUnsubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { ticketId?: unknown },
  ) {
    const user = client.data.user as CurrentUser | undefined;
    const ticketId =
      typeof body?.ticketId === 'number'
        ? body.ticketId
        : Number(body?.ticketId);
    if (user && Number.isInteger(ticketId)) {
      await client.leave(publicRoom(user.companyId, ticketId));
      await client.leave(staffRoom(user.companyId, ticketId));
    }
    return { ok: true };
  }

  private async emitToEligible(
    companyId: number,
    ticketId: number,
    room: string,
    event: string,
    staffOnly: boolean,
  ) {
    const sockets = await this.server.in(room).fetchSockets();
    for (const socket of sockets) {
      const user = await this.freshSocketUser(socket);
      if (!user || user.companyId !== companyId) continue;
      if (staffOnly && !isStaff(user.role)) continue;
      if (!(await this.ticketScopeAllows(user, ticketId))) continue;
      socket.emit(event, { ticketId });
    }
  }

  /** Call ONLY after the REST mutation transaction has committed. */
  async emitTicketUpdated(companyId: number, ticketId: number) {
    await this.emitToEligible(
      companyId,
      ticketId,
      publicRoom(companyId, ticketId),
      'ticket:updated',
      false,
    );
  }

  /** Internal-note invalidation: staff room only, never any customer path. */
  async emitStaffUpdated(companyId: number, ticketId: number) {
    await this.emitToEligible(
      companyId,
      ticketId,
      staffRoom(companyId, ticketId),
      'ticket:staff-updated',
      true,
    );
  }
}
