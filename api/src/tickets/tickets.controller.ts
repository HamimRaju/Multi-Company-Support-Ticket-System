import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUserDecorator } from '../auth/current-user.decorator';
import type { CurrentUser } from '../auth/current-user.type';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { CreateMessageDto } from './dto/create-message.dto';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { ListTicketsDto } from './dto/list-tickets.dto';
import {
  UpdateAssigneeDto,
  UpdatePriorityDto,
  UpdateStatusDto,
} from './dto/update-ticket.dto';
import { MulterExceptionFilter } from './multer-exception.filter';
import { TicketsGateway } from '../realtime/tickets.gateway';
import { MAX_ATTACHMENT_BYTES, TicketsService } from './tickets.service';

interface UploadedTicketFile {
  originalname: string;
  buffer: Buffer;
  size: number;
}

@Controller('tickets')
@UseGuards(JwtAuthGuard)
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly gateway: TicketsGateway,
  ) {}

  @Post()
  @Roles('CUSTOMER')
  @UseGuards(RolesGuard)
  @UseFilters(MulterExceptionFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 },
    }),
  )
  create(
    @CurrentUserDecorator() user: CurrentUser,
    @Body() dto: CreateTicketDto,
    @UploadedFile() file?: UploadedTicketFile,
  ) {
    if (!file) {
      throw new BadRequestException('Exactly one attachment file is required');
    }
    return this.tickets.create(user, dto, {
      originalname: file.originalname,
      buffer: file.buffer,
      size: file.size,
    });
  }

  @Get()
  list(@CurrentUserDecorator() user: CurrentUser, @Query() query: ListTicketsDto) {
    return this.tickets.list(user, query);
  }

  @Get(':id')
  getOne(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tickets.getOne(user, id);
  }

  @Get(':id/messages')
  messages(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tickets.listMessages(user, id);
  }

  @Get(':id/activity')
  activity(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tickets.listActivity(user, id);
  }

  @Get(':id/attachment')
  async attachment(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Res() response: Response,
  ) {
    const attachment = await this.tickets.getAttachment(user, id);
    const filename = encodeURIComponent(attachment.safeName);
    response
      .status(200)
      .set({
        'Content-Type': attachment.contentType,
        'Content-Length': String(attachment.size),
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      })
      .send(attachment.bytes);
  }

  @Patch(':id/status')
  @Roles('ADMIN', 'AGENT')
  @UseGuards(RolesGuard)
  async updateStatus(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStatusDto,
  ) {
    const result = await this.tickets.updateStatus(user, id, dto);
    await this.gateway.emitTicketUpdated(user.companyId, id);
    return result;
  }

  @Patch(':id/priority')
  @Roles('ADMIN', 'AGENT')
  @UseGuards(RolesGuard)
  async updatePriority(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePriorityDto,
  ) {
    const result = await this.tickets.updatePriority(user, id, dto);
    await this.gateway.emitTicketUpdated(user.companyId, id);
    return result;
  }

  @Patch(':id/assignee')
  @Roles('ADMIN', 'AGENT')
  @UseGuards(RolesGuard)
  async updateAssignee(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateAssigneeDto,
  ) {
    const result = await this.tickets.updateAssignee(user, id, dto);
    await this.gateway.emitTicketUpdated(user.companyId, id);
    return result;
  }

  @Post(':id/replies')
  @Roles('AGENT', 'CUSTOMER')
  @UseGuards(RolesGuard)
  async reply(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateMessageDto,
  ) {
    const result = await this.tickets.addReply(user, id, dto);
    await this.gateway.emitTicketUpdated(user.companyId, id);
    return result;
  }

  @Post(':id/notes')
  @Roles('AGENT')
  @UseGuards(RolesGuard)
  async note(
    @CurrentUserDecorator() user: CurrentUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateMessageDto,
  ) {
    const result = await this.tickets.addNote(user, id, dto);
    await this.gateway.emitStaffUpdated(user.companyId, id);
    return result;
  }
}
