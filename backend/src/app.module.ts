import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { JobsService } from './jobs.service';
import { SummaryService } from './summary.service';
import { TemplatesService } from './templates.service';

@Module({
  controllers: [AppController],
  providers: [JobsService, SummaryService, TemplatesService],
})
export class AppModule {}
