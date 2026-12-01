import { Module } from '@nestjs/common';
import { ExtractionModule } from './extraction/extraction.module';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  imports: [ExtractionModule],
  controllers: [JobsController],
  providers: [JobsService],
})
export class JobsModule {}
