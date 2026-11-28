import { Injectable } from '@nestjs/common';

/** Counts how often the global filter had to answer internal_error. Tests assert it stays 0. */
@Injectable()
export class ErrorStats {
  internalErrors = 0;
}
