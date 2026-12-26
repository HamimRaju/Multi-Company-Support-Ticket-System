import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUserDecorator } from '../auth/current-user.decorator';
import type { CurrentUser } from '../auth/current-user.type';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AgentsService } from './agents.service';
import { CreateAgentDto } from './dto/create-agent.dto';
import { UpdateAgentDto } from './dto/update-agent.dto';

/**
 * Agent management strictly inside the caller's own company.
 * Reads (ADMIN/AGENT) power assignment + filter UI; writes stay ADMIN-only.
 */
@Controller('agents')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Get()
  @Roles('ADMIN', 'AGENT')
  list(@CurrentUserDecorator() user: CurrentUser) {
    return this.agents.list(user.companyId);
  }

  @Get('workload')
  @Roles('ADMIN', 'AGENT')
  workload(@CurrentUserDecorator() user: CurrentUser) {
    return this.agents.workload(user.companyId);
  }

  @Post()
  @Roles('ADMIN')
  create(@CurrentUserDecorator() user: CurrentUser, @Body() dto: CreateAgentDto) {
    return this.agents.create(user.companyId, dto);
  }

  @Patch(':id')
  @Roles('ADMIN')
  update(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAgentDto,
  ) {
    return this.agents.update(user.companyId, id, dto);
  }
}
