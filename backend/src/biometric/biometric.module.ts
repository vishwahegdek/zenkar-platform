import { Module } from '@nestjs/common';
import { BiometricController } from './biometric.controller';
import { BiometricService } from './biometric.service';
import { IclockController } from './iclock.controller';

/** Fingerprint attendance device (eSSL K21 Pro) over ZKTeco ADMS push. [BIO-01] */
@Module({
  controllers: [IclockController, BiometricController],
  providers: [BiometricService],
})
export class BiometricModule {}
