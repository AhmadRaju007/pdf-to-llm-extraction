import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { respond } from '../common/http.js';
import { HealthService } from './health.service.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  @Get()
  async check(@Res({ passthrough: true }) res: Response) {
    return respond(res, await this.health.check());
  }
}
