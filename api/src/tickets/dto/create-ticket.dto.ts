import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { Priority } from '../../generated/prisma/enums';

// The attachment arrives as a separate multipart file field; it is validated
// separately (size + magic bytes) and never trusted as a DTO field.
export class CreateTicketDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  description: string;

  @IsEnum(Priority)
  priority: Priority;
}
