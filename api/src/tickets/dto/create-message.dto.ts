import { IsString, MaxLength, MinLength } from 'class-validator';

// Separate endpoints for public replies vs internal notes: there is no
// client-controlled "internal" flag, so a customer can never smuggle a note in.
export class CreateMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  body: string;
}
