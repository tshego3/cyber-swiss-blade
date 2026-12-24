import type { ToolModule } from '../core/types';
import { aesModule } from './aes/module';
import { aiModule } from './ai/module';
import { audioModule } from './audio/module';
import { base64Module } from './base64/module';
import { chatModule } from './chat/module';
import { docsModule } from './docs/module';
import { textModule } from './text/module';
import { calculatorsModule } from './calculators/module';
import { propertyModule } from './property/module';
import { quotationsModule } from './quotations/module';
import { repositoryModule } from './repository/module';
import { taxModule } from './tax/module';
import { timesheetModule } from './timesheet/module';

export const MODULES: readonly ToolModule[] = [timesheetModule, quotationsModule, repositoryModule, taxModule, propertyModule, calculatorsModule, aesModule, base64Module, textModule, audioModule, chatModule, aiModule, docsModule];
