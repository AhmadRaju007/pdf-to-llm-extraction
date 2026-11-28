import { Module } from '@nestjs/common';
import { ValuesController } from './values.controller.js';
import { ValuesService } from './values.service.js';

@Module({ controllers: [ValuesController], providers: [ValuesService] })
export class ValuesModule {}
