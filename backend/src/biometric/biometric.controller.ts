import { Body, Controller, Get, Param, ParseIntPipe, Patch, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { BiometricService } from './biometric.service';

class UpdateDeviceDto {
  @IsOptional() @IsString() @MaxLength(60) name?: string | null;
  @IsOptional() @IsBoolean() enabled?: boolean;
  /** Comma-separated addresses; empty = accept from any address */
  @IsOptional() @IsString() @MaxLength(300) allowedIps?: string | null;
}

class SetPinDto {
  /** Device user ID, or null / "" to clear */
  @IsOptional() @IsString() @MaxLength(32) pin?: string | null;
}

/** Fingerprint device admin: devices, matching device users to labourers, daily punches. [BIO-01] */
@ApiTags('biometric')
@Controller('biometric')
export class BiometricController {
  constructor(private biometric: BiometricService) {}

  @Get('devices')
  devices() {
    return this.biometric.listDevices();
  }

  @Patch('devices/:id')
  updateDevice(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateDeviceDto) {
    return this.biometric.updateDevice(id, dto);
  }

  /** Device users (from punches and the device's user list) with their labourer, and all labourers */
  @Get('people')
  people() {
    return this.biometric.people();
  }

  @Patch('labourers/:id/pin')
  setPin(@Param('id', ParseIntPipe) id: number, @Body() dto: SetPinDto) {
    return this.biometric.setLabourerPin(id, dto.pin ?? null);
  }

  /** Punches for one day (YYYY-MM-DD, Indian time), grouped per person */
  @Get('day')
  day(@Query('date') date: string) {
    return this.biometric.day(date);
  }
}
