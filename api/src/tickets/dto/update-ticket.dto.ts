import { IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { Priority, TicketStatus } from '../../generated/prisma/enums';

export class UpdateStatusDto {
  @IsEnum(TicketStatus)
  status: TicketStatus;
}

export class UpdatePriorityDto {
  @IsEnum(Priority)
  priority: Priority;
}

export class UpdateAssigneeDto {
  // null explicitly unassigns. IsOptional skips both null and undefined.
  @IsOptional()
  @IsInt()
  @Min(1)
  assigneeId?: number | null;
}
