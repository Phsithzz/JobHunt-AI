import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { HealthResponse } from '@jobhunt/shared';
import { Public } from '../auth/public.decorator';
import { HealthService } from './health.service';

@ApiTags('health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.status !== 'ok') {
      // Passing an object makes it the response body, so clients get the same shape on 503.
      throw new ServiceUnavailableException(result);
    }
    return result;
  }
}
