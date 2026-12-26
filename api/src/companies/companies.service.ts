import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Company for the authenticated DB user — the id never comes from the client. */
  async findMine(companyId: number) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, name: true, createdAt: true, updatedAt: true },
    });
    if (!company) throw new NotFoundException('Company not found');
    return company;
  }
}
