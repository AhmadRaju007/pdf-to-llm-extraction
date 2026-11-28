import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ok } from '@lomi/core';
import { respond } from '../common/http.js';
import { DocumentsService } from './documents.service.js';

@Controller('documents')
export class DocumentsController {
  constructor(@Inject(DocumentsService) private readonly documents: DocumentsService) {}

  @Post()
  @UseGuards(ThrottlerGuard)
  @UseInterceptors(FileInterceptor('file'))
  async create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    return respond(res, await this.documents.create(file, body), 202);
  }

  @Get()
  async list(@Res({ passthrough: true }) res: Response) {
    return respond(res, await this.documents.list());
  }

  @Post(':id/versions')
  @UseGuards(ThrottlerGuard)
  @UseInterceptors(FileInterceptor('file'))
  async uploadVersion(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.documents.uploadVersion(id, file);
    if (!result.ok) return respond(res, result);
    const { accepted, created } = result.data;
    return respond(res, ok(accepted), created ? 202 : 200);
  }

  @Get(':id/progress')
  async progress(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    return respond(res, await this.documents.progress(id));
  }

  @Post(':id/retry')
  async retry(@Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    return respond(res, await this.documents.retry(id), 202);
  }

  @Get(':id')
  async get(@Param('id') id: string, @Query() query: unknown, @Res({ passthrough: true }) res: Response) {
    return respond(res, await this.documents.get(id, query), 200);
  }
}
