import { ERROR_MESSAGES } from '@lomi/core';
import type { ErrorCode } from '@lomi/core';
import { Catch, HttpException, Inject, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CONFIG, describeBytes } from './config.js';
import type { AppConfig } from './config.js';
import { ErrorStats } from './error-stats.js';
import { HTTP_STATUS, errorBody } from './http.js';
import { requestIdOf } from './request-id.js';

interface Known {
  code: ErrorCode;
  message: string;
}

const JSON_MESSAGE = 'The request body is not valid JSON. Send a well-formed JSON body and try again.';

/**
 * Last line of defence. Services never throw, so anything arriving here is a
 * framework error (bad JSON, upload limit, unknown route) or a bug. Known
 * framework errors map to their codes; everything else is logged with a
 * request id and answered with a generic internal_error.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  constructor(
    @Inject(ErrorStats) private readonly stats: ErrorStats,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    if (res.headersSent) return;

    const known = this.classify(exception);
    if (known) {
      res.status(HTTP_STATUS[known.code]).json(errorBody(known.code, known.message));
      return;
    }

    const requestId = requestIdOf(req);
    this.stats.internalErrors++;
    this.logger.error(
      `[${requestId}] ${req.method} ${req.originalUrl} failed: ${exception instanceof Error ? exception.message : String(exception)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    res
      .status(HTTP_STATUS.internal_error)
      .json({ ...errorBody('internal_error', ERROR_MESSAGES.internal_error), requestId });
  }

  private classify(e: unknown): Known | null {
    if (e instanceof HttpException) {
      const status = e.getStatus();
      if (status === 404) return { code: 'route_not_found', message: ERROR_MESSAGES.route_not_found };
      if (status === 413) return this.tooLarge();
      if (status === 400) {
        const message = /JSON/i.test(e.message) ? JSON_MESSAGE : ERROR_MESSAGES.validation_failed;
        return { code: 'validation_failed', message };
      }
      return null;
    }
    // body-parser errors that reach the filter as plain http-errors
    if (typeof e === 'object' && e !== null && 'type' in e) {
      const type = (e as { type: unknown }).type;
      if (type === 'entity.parse.failed') return { code: 'validation_failed', message: JSON_MESSAGE };
      if (type === 'entity.too.large') {
        return {
          code: 'validation_failed',
          message: 'The request body is too large. Send a smaller request.',
        };
      }
    }
    return null;
  }

  private tooLarge(): Known {
    return {
      code: 'file_too_large',
      message: `The uploaded file is larger than ${describeBytes(this.config.maxUploadBytes)}. Upload a smaller PDF.`,
    };
  }
}
