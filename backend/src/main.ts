import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ValidationPipe } from '@nestjs/common';
import { text } from 'express';
import { AppModule } from './app.module';
import { getJwtSecret } from './auth/jwt-secret';

async function bootstrap() {
  // Warn (never block) if the JWT secret is insecure [BE-04]
  getJwtSecret();

  const app = await NestFactory.create(AppModule);
  // The fingerprint device posts plain text (sometimes labelled as a form): read it as text
  // before Nest's JSON / form parsers see it. Registered first, so it wins for these paths. [BIO-01]
  app.use('/api/iclock', text({ type: () => true, limit: '10mb' }));
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.setGlobalPrefix('api');
  app.enableCors(); // Allow Frontend to connect

  const config = new DocumentBuilder()
    .setTitle('Zenkar Order Book API')
    .setDescription('The Order Book API description')
    .setVersion('1.0')
    .addBearerAuth()
    .addSecurityRequirements('bearer')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
