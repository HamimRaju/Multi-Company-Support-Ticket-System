import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import type { User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAgentDto } from './dto/create-agent.dto';
import { UpdateAgentDto } from './dto/update-agent.dto';

type SafeUser = Omit<User, 'passwordHash'>;

function toSafeUser(user: User): SafeUser {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class AgentsService {
  constructor(private readonly prisma: PrismaService) {}

  /** All queries are scoped to the admin's DB company; foreign ids read as 404. */
  async list(companyId: number) {
    const agents = await this.prisma.user.findMany({
      where: { companyId, role: 'AGENT' },
      orderBy: { id: 'asc' },
    });
    return agents.map(toSafeUser);
  }

  /** Real open-ticket workload per agent (own company only) for the roster UI. */
  async workload(companyId: number) {
    const grouped = await this.prisma.ticket.groupBy({
      by: ['assigneeId'],
      where: {
        companyId,
        assigneeId: { not: null },
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      },
      _count: { _all: true },
    });
    return grouped
      .filter((g) => g.assigneeId !== null)
      .map((g) => ({ agentId: g.assigneeId as number, openTickets: g._count._all }));
  }

  async create(companyId: number, dto: CreateAgentDto) {
    try {
      const agent = await this.prisma.user.create({
        data: {
          companyId,
          name: dto.name.trim(),
          email: dto.email.trim().toLowerCase(),
          passwordHash: await argon2.hash(dto.password),
          role: 'AGENT',
          active: true,
        },
      });
      return toSafeUser(agent);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }

  async update(companyId: number, id: number, dto: UpdateAgentDto) {
    const existing = await this.prisma.user.findFirst({
      where: { id, companyId, role: 'AGENT' },
    });
    if (!existing) throw new NotFoundException('Agent not found');

    try {
      const agent = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.email !== undefined
            ? { email: dto.email.trim().toLowerCase() }
            : {}),
          ...(dto.password !== undefined
            ? { passwordHash: await argon2.hash(dto.password) }
            : {}),
          ...(dto.active !== undefined ? { active: dto.active } : {}),
        },
      });
      return toSafeUser(agent);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('An account with this email already exists');
      }
      throw error;
    }
  }
}
