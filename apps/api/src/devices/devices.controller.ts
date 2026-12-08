import { Body, Controller, Delete, HttpCode, Put } from '@nestjs/common';
import { deviceTokenSchema, type DeviceTokenInput } from '@jobhunt/shared';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUserId } from '../auth/current-user.decorator';
import { ACCESS_COOKIE_AUTH } from '../swagger';
import { DevicesService } from './devices.service';

/** The Android app registers its push token here after sign-in and removes it on sign-out. */
@ApiTags('devices')
@ApiCookieAuth(ACCESS_COOKIE_AUTH)
@Controller('devices')
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Put()
  @HttpCode(204)
  register(
    @CurrentUserId() userId: string,
    @Body({ schema: deviceTokenSchema }) input: DeviceTokenInput,
  ): Promise<void> {
    return this.devices.register(userId, input.token);
  }

  @Delete()
  @HttpCode(204)
  unregister(
    @CurrentUserId() userId: string,
    @Body({ schema: deviceTokenSchema }) input: DeviceTokenInput,
  ): Promise<void> {
    return this.devices.unregister(userId, input.token);
  }
}
