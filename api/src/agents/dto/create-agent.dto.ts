import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

// No companyId / role fields: the global pipe forbids non-whitelisted props,
// so a caller cannot smuggle tenant or privilege escalation through this DTO.
export class CreateAgentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}
