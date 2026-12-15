import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';
import { cfg } from './config';
import { JobsService } from './jobs.service';
import { setupLive } from './live';

async function bootstrap() {
  mkdirSync(join(cfg.dataDir, 'uploads'), { recursive: true });
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({ origin: cfg.origin.split(','), exposedHeaders: ['Content-Disposition'] });

  // Big uploads take longer than Node's default 5 minute request limit.
  const server = app.getHttpServer();
  server.requestTimeout = 0;
  server.headersTimeout = 60_000;

  // live recording over WebSocket: ws://127.0.0.1:4000/api/live
  setupLive(server, app.get(JobsService));

  await app.listen(cfg.port, cfg.host);
  console.log(`API ready on http://${cfg.host}:${cfg.port}/api  (speech server: ${cfg.speechUrl})`);
  if (cfg.speechKey.length < 16) console.warn('SPEECH_API_KEY is not set (or too short). Transcription calls will be refused.');
}
bootstrap();
