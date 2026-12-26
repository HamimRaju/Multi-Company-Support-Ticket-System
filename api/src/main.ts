// Load .env into process.env BEFORE other imports evaluate (gateway CORS reads APP_ORIGIN at decoration time).
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({ origin: config.get<string>('APP_ORIGIN') ?? 'http://localhost:3000' });
  const port = config.get<number>('PORT') ?? 4000;
  await app.listen(port);
}
bootstrap();
