import { Body, Controller, Inject, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { respond } from '../common/http.js';
import { ValuesService } from './values.service.js';

@Controller('values')
export class ValuesController {
  constructor(@Inject(ValuesService) private readonly values: ValuesService) {}

  @Post(':id/review')
  async review(@Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    return respond(res, await this.values.review(id, body), 201);
  }
}
