import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { CurrentUser } from '../auth/current-user.type';
import type { Priority, TicketStatus } from '../generated/prisma/enums';
import type { PrismaClient } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMessageDto } from './dto/create-message.dto';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { ListTicketsDto } from './dto/list-tickets.dto';
import { UpdateAssigneeDto, UpdatePriorityDto, UpdateStatusDto } from './dto/update-ticket.dto';
import { computeFirstResponseDue, computeSlaState } from './sla';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

type Db = PrismaClient;
type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];

interface TicketRow {
  id: number;
  company_id: number;
  customer_id: number;
  assignee_id: number | null;
  title: string;
  description: string;
  priority: Priority;
  status: TicketStatus;
  first_response_due_at: Date;
  first_responded_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface ValidatedFile {
  originalname: string;
  buffer: Buffer;
  size: number;
}

const STAFF_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['RESOLVED'],
  RESOLVED: ['CLOSED'],
  CLOSED: [],
};

type DetectedType = 'pdf' | 'png' | 'jpeg';

/** Actual content signature check — client-reported MIME/extension are never trusted alone. */
export function detectFileType(buffer: Buffer): DetectedType | null {
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).equals(Buffer.from('%PDF-', 'ascii'))
  ) {
    return 'pdf';
  }
  if (
    buffer.length >= 8 &&
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'jpeg';
  }
  return null;
}

const TYPE_META: Record<DetectedType, { contentType: string; extensions: string[] }> = {
  pdf: { contentType: 'application/pdf', extensions: ['.pdf'] },
  png: { contentType: 'image/png', extensions: ['.png'] },
  jpeg: { contentType: 'image/jpeg', extensions: ['.jpg', '.jpeg'] },
};

function safeFilename(originalname: string): string {
  const base = (originalname ?? '').split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[^\w.\- ]+/g, '_').trim();
  return (cleaned || 'attachment').slice(0, 255);
}

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService) {}

  // --- scoping / DTO helpers -------------------------------------------------

  private scopeWhere(user: CurrentUser) {
    return {
      companyId: user.companyId,
      ...(user.role === 'CUSTOMER' ? { customerId: user.id } : {}),
    };
  }

  private ticketInclude() {
    return {
      customer: { select: { name: true } },
      assignee: { select: { name: true } },
      attachment: {
        select: {
          id: true,
          safeName: true,
          contentType: true,
          size: true,
          createdAt: true,
        },
      },
    } as const;
  }

  private toTicketDto(ticket: {
    id: number;
    title: string;
    description: string;
    priority: Priority;
    status: TicketStatus;
    firstResponseDueAt: Date;
    firstRespondedAt: Date | null;
    assigneeId: number | null;
    createdAt: Date;
    updatedAt: Date;
    customer: { name: string };
    assignee: { name: string } | null;
    attachment: {
      id: number;
      safeName: string;
      contentType: string;
      size: number;
      createdAt: Date;
    } | null;
  }) {
    return {
      id: ticket.id,
      title: ticket.title,
      description: ticket.description,
      priority: ticket.priority,
      status: ticket.status,
      customerDisplayName: ticket.customer.name,
      assigneeDisplayName: ticket.assignee?.name ?? null,
      assigneeId: ticket.assigneeId,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      firstResponseDueAt: ticket.firstResponseDueAt,
      firstRespondedAt: ticket.firstRespondedAt,
      slaState: computeSlaState(ticket.firstResponseDueAt, ticket.firstRespondedAt),
      attachment: ticket.attachment
        ? {
            id: ticket.attachment.id,
            safeName: ticket.attachment.safeName,
            contentType: ticket.attachment.contentType,
            size: ticket.attachment.size,
            createdAt: ticket.attachment.createdAt,
          }
        : null,
    };
  }

  private async findScopedTicket(client: Db | Tx, user: CurrentUser, id: number) {
    const ticket = await (client as Db).ticket.findFirst({
      where: { id, ...this.scopeWhere(user) },
      include: this.ticketInclude(),
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  /** Customer DTOs explicitly omit `kind` and any author role of internal actors. */
  private toMessageDto(
    message: {
      id: number;
      body: string;
      kind: string;
      createdAt: Date;
      author: { name: string; role: string };
    },
    viewerRole: string,
  ) {
    const base = {
      id: message.id,
      authorDisplayName: message.author.name,
      body: message.body,
      createdAt: message.createdAt,
    };
    return viewerRole === 'CUSTOMER'
      ? base
      : { ...base, authorRole: message.author.role, kind: message.kind };
  }

  private async logChange(
    tx: Tx,
    user: CurrentUser,
    ticketId: number,
    field: string,
    oldValue: string | null,
    newValue: string | null,
  ) {
    await tx.activityLog.create({
      data: {
        companyId: user.companyId,
        ticketId,
        actorId: user.id,
        field,
        oldValue,
        newValue,
      },
    });
  }

  /**
   * Runs `work` inside one transaction holding the scoped ticket row lock.
   * Re-reads the actor from the DB inside the transaction (role/active/company
   * must still match the guard-resolved identity) before touching anything.
   */
  private async withLockedTicket<T>(
    user: CurrentUser,
    ticketId: number,
    work: (tx: Tx, ticket: TicketRow) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const fresh = await tx.user.findUnique({
        where: { id: user.id },
        select: { id: true, companyId: true, role: true, active: true },
      });
      if (
        !fresh ||
        !fresh.active ||
        fresh.companyId !== user.companyId ||
        fresh.role !== user.role
      ) {
        throw new UnauthorizedException('Account is inactive or no longer exists');
      }
      const rows = await tx.$queryRaw<TicketRow[]>`
        SELECT id, company_id, customer_id, assignee_id, title, description,
               priority, status, first_response_due_at, first_responded_at,
               created_at, updated_at
        FROM tickets
        WHERE id = ${ticketId} AND company_id = ${user.companyId}
        FOR UPDATE`;
      const ticket = rows[0];
      if (!ticket) throw new NotFoundException('Ticket not found');
      if (user.role === 'CUSTOMER' && ticket.customer_id !== user.id) {
        throw new NotFoundException('Ticket not found');
      }
      return work(tx, ticket);
    });
  }

  // --- create / list / reads ---------------------------------------------------

  async create(user: CurrentUser, dto: CreateTicketDto, file: ValidatedFile) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Exactly one attachment file is required');
    }
    if (file.buffer.length > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException('Attachment exceeds the 5 MB limit');
    }
    const detected = detectFileType(file.buffer);
    const safeName = safeFilename(file.originalname);
    const ext = safeName.slice(safeName.lastIndexOf('.')).toLowerCase();
    if (!detected || !TYPE_META[detected].extensions.includes(ext)) {
      throw new BadRequestException(
        'Attachment must be a PDF, PNG, or JPG file with matching content',
      );
    }
    const createdAt = new Date();
    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.ticket.create({
        data: {
          companyId: user.companyId,
          customerId: user.id,
          title: dto.title.trim(),
          description: dto.description.trim(),
          priority: dto.priority,
          firstResponseDueAt: computeFirstResponseDue(createdAt, dto.priority),
          attachment: {
            create: {
              company: { connect: { id: user.companyId } },
              safeName,
              contentType: TYPE_META[detected].contentType,
              size: file.buffer.length,
              bytes: Uint8Array.from(file.buffer),
            },
          },
        },
      });
      return tx.ticket.findFirstOrThrow({
        where: { id: created.id, companyId: user.companyId },
        include: this.ticketInclude(),
      });
    });
    return this.toTicketDto(ticket);
  }

  async list(user: CurrentUser, dto: ListTicketsDto) {
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const [field, dir] = (dto.sort ?? 'createdAt:desc').split(':') as [
      'createdAt' | 'updatedAt' | 'firstResponseDueAt' | 'priority',
      'asc' | 'desc',
    ];
    const where = {
      ...this.scopeWhere(user),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.priority ? { priority: dto.priority } : {}),
      ...(dto.agentId !== undefined ? { assigneeId: dto.agentId } : {}),
      ...(dto.q
        ? {
            OR: [
              { title: { contains: dto.q, mode: 'insensitive' as const } },
              { description: { contains: dto.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.ticket.findMany({
        where,
        include: this.ticketInclude(),
        orderBy: [{ [field]: dir }, { id: dir }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ticket.count({ where }),
    ]);
    return { data: rows.map((t) => this.toTicketDto(t)), page, limit, total };
  }

  async getOne(user: CurrentUser, id: number) {
    return this.toTicketDto(await this.findScopedTicket(this.prisma, user, id));
  }

  async listMessages(user: CurrentUser, id: number) {
    await this.findScopedTicket(this.prisma, user, id);
    const messages = await this.prisma.message.findMany({
      where: {
        companyId: user.companyId,
        ticketId: id,
        // Hard redaction at the query level: customers never fetch internal rows.
        ...(user.role === 'CUSTOMER' ? { kind: 'PUBLIC' as const } : {}),
      },
      include: { author: { select: { name: true, role: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return messages.map((m) => this.toMessageDto(m, user.role));
  }

  async listActivity(user: CurrentUser, id: number) {
    await this.findScopedTicket(this.prisma, user, id);
    const logs = await this.prisma.activityLog.findMany({
      where: { companyId: user.companyId, ticketId: id },
      include: { actor: { select: { name: true, role: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return logs.map((log) => {
      const base = {
        id: log.id,
        field: log.field,
        oldValue: log.oldValue,
        newValue: log.newValue,
        createdAt: log.createdAt,
      };
      // Customers get the safe change history only — no actor identity.
      return user.role === 'CUSTOMER'
        ? base
        : {
            ...base,
            actorDisplayName: log.actor.name,
            actorRole: log.actor.role,
          };
    });
  }

  async getAttachment(user: CurrentUser, id: number) {
    await this.findScopedTicket(this.prisma, user, id);
    const attachment = await this.prisma.attachment.findFirst({
      where: { companyId: user.companyId, ticketId: id },
      select: { safeName: true, contentType: true, size: true, bytes: true },
    });
    if (!attachment) throw new NotFoundException('Attachment not found');
    return attachment;
  }

  // --- mutations (all locked) --------------------------------------------------

  async updateStatus(user: CurrentUser, id: number, dto: UpdateStatusDto) {
    await this.withLockedTicket(user, id, async (tx, ticket) => {
      if (ticket.status === dto.status) return; // unchanged: no-op, no log
      if (!STAFF_TRANSITIONS[ticket.status].includes(dto.status)) {
        throw new ConflictException(
          `Invalid status transition ${ticket.status} -> ${dto.status}`,
        );
      }
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { status: dto.status },
      });
      await this.logChange(tx, user, ticket.id, 'status', ticket.status, dto.status);
    });
    return this.getOne(user, id);
  }

  async updatePriority(user: CurrentUser, id: number, dto: UpdatePriorityDto) {
    await this.withLockedTicket(user, id, async (tx, ticket) => {
      if (ticket.priority === dto.priority) return;
      // Before the first response, recompute from the ORIGINAL created_at;
      // after it, the deadline is frozen. Reopen never resets SLA either.
      const firstResponseDueAt = ticket.first_responded_at
        ? ticket.first_response_due_at
        : computeFirstResponseDue(ticket.created_at, dto.priority);
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { priority: dto.priority, firstResponseDueAt },
      });
      await this.logChange(tx, user, ticket.id, 'priority', ticket.priority, dto.priority);
    });
    return this.getOne(user, id);
  }

  async updateAssignee(user: CurrentUser, id: number, dto: UpdateAssigneeDto) {
    const nextAssigneeId = dto.assigneeId ?? null;
    await this.withLockedTicket(user, id, async (tx, ticket) => {
      if (ticket.assignee_id === nextAssigneeId) return;
      if (nextAssigneeId !== null) {
        const agent = await tx.user.findFirst({
          where: {
            id: nextAssigneeId,
            companyId: user.companyId,
            role: 'AGENT',
            active: true,
          },
          select: { id: true },
        });
        if (!agent) {
          throw new BadRequestException(
            'Assignee must be an active agent in your company',
          );
        }
      }
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { assigneeId: nextAssigneeId },
      });
      await this.logChange(
        tx,
        user,
        ticket.id,
        'assignee',
        ticket.assignee_id === null ? null : String(ticket.assignee_id),
        nextAssigneeId === null ? null : String(nextAssigneeId),
      );
    });
    return this.getOne(user, id);
  }

  async addReply(user: CurrentUser, id: number, dto: CreateMessageDto) {
    const now = new Date();
    const message = await this.withLockedTicket(user, id, async (tx, ticket) => {
      if (ticket.status === 'CLOSED') {
        throw new ConflictException('Ticket is closed and cannot receive replies');
      }
      const created = await tx.message.create({
        data: {
          companyId: user.companyId,
          ticketId: ticket.id,
          authorId: user.id,
          body: dto.body.trim(),
          kind: 'PUBLIC',
        },
        include: { author: { select: { name: true, role: true } } },
      });
      const data: { firstRespondedAt?: Date; status?: TicketStatus } = {};
      // First response = first AGENT public reply only (never a note/customer reply).
      if (user.role === 'AGENT' && !ticket.first_responded_at) {
        data.firstRespondedAt = now;
      }
      // Customer reply on a resolved ticket reopens it, in this same transaction.
      if (user.role === 'CUSTOMER' && ticket.status === 'RESOLVED') {
        data.status = 'OPEN';
      }
      if (Object.keys(data).length) {
        await tx.ticket.update({ where: { id: ticket.id }, data });
      }
      if (data.status === 'OPEN') {
        await this.logChange(tx, user, ticket.id, 'status', ticket.status, 'OPEN');
      }
      return created;
    });
    return this.toMessageDto(message, user.role);
  }

  async addNote(user: CurrentUser, id: number, dto: CreateMessageDto) {
    const message = await this.withLockedTicket(user, id, async (tx, ticket) => {
      if (ticket.status === 'CLOSED') {
        throw new ConflictException('Ticket is closed and cannot receive notes');
      }
      // Deliberately no ticket update and no activity log: internal notes
      // must not move any public timestamp/counter and never set first response.
      return tx.message.create({
        data: {
          companyId: user.companyId,
          ticketId: ticket.id,
          authorId: user.id,
          body: dto.body.trim(),
          kind: 'INTERNAL',
        },
        include: { author: { select: { name: true, role: true } } },
      });
    });
    return this.toMessageDto(message, user.role);
  }
}
