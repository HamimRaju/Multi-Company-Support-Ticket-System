import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { CurrentUser } from './current-user.type';

export const CurrentUserDecorator = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentUser =>
    ctx.switchToHttp().getRequest().user,
);
