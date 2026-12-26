import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { toCurrentUser } from './current-user.type';
import type { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * Global unique-email lookup is the only unscoped query (login has no tenant yet).
   * Unknown email, wrong password, and inactive accounts all fail identically.
   */
  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    const ok =
      user && user.active
        ? await argon2.verify(user.passwordHash, dto.password).catch(() => false)
        : false;
    if (!user || !ok) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const accessToken = await this.jwt.signAsync({ sub: user.id });
    return { accessToken, user: toCurrentUser(user) };
  }
}
