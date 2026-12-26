import {
  BadRequestException,
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  PayloadTooLargeException,
} from '@nestjs/common';

/** Maps multer failures: size overflow -> 413, everything else -> 400. */
@Catch()
export class MulterExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const err = exception as { name?: string; code?: string };
    if (err?.name === 'MulterError') {
      if (err.code === 'LIMIT_FILE_SIZE') {
        throw new PayloadTooLargeException('Attachment exceeds the 5 MB limit');
      }
      throw new BadRequestException(`Invalid file upload (${err.code ?? 'unknown'})`);
    }
    throw exception;
  }
}
