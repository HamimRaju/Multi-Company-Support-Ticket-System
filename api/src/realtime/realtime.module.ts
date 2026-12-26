import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { TicketsGateway } from './tickets.gateway';

@Module({
  imports: [AuthModule],
  providers: [TicketsGateway],
  exports: [TicketsGateway],
})
export class RealtimeModule {}
