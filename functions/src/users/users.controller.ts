import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AllowUnverified } from '../common/decorators/allow-unverified.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { DocumentIdPipe } from '../common/pipes/document-id.pipe.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import {
  type PublicUserProfileResponse,
  type SyncUserInput,
  syncUserSchema,
  type UpdateProfileInput,
  updateProfileSchema,
  type UserProfileResponse,
} from './dto/user.schemas.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  syncProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: syncUserSchema }) body: SyncUserInput,
  ): Promise<UserProfileResponse> {
    return this.usersService.syncProfile(user, body);
  }

  @Get('me')
  getMyProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UserProfileResponse> {
    return this.usersService.getMyProfile(user);
  }

  @Patch('me')
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileInput,
  ): Promise<UserProfileResponse> {
    return this.usersService.updateMyProfile(user, body);
  }

  @Delete('me')
  @AllowUnverified()
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteMyAccount(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.usersService.deleteMyAccount(user);
  }

  @Get(':uid')
  @Public()
  getPublicProfile(
    @Param('uid', DocumentIdPipe) uid: string,
  ): Promise<PublicUserProfileResponse> {
    return this.usersService.getPublicProfile(uid);
  }
}
