import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CreateDraftSchema,
  UpdateMessageSchema,
} from '@vanguard/validators';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { CurrentPrincipal } from '../auth/auth.decorators';
import type { AuthenticatedPrincipal } from '../auth/auth.types';
import {
  MailService,
  type DraftMessage,
  type FolderListItem,
  type MailboxListItem,
  type MailMessageListItem,
  type UpdatedMailMessage,
} from './mail.service';

function parseBody<T>(
  schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { flatten(): unknown } } },
  body: unknown
): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
  return parsed.data;
}

@Controller('mailboxes')
@UseGuards(AccessTokenGuard)
export class MailController {
  constructor(private readonly mailService: MailService) {}

  @Get()
  listMailboxes(@CurrentPrincipal() principal: AuthenticatedPrincipal): Promise<MailboxListItem[]> {
    return this.mailService.listMailboxes(principal);
  }

  @Get(':mailboxId/folders')
  listFolders(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mailboxId') mailboxId: string
  ): Promise<FolderListItem[]> {
    return this.mailService.listFolders(principal, mailboxId);
  }

  @Get(':mailboxId/messages')
  listMessages(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mailboxId') mailboxId: string,
    @Query('folderId') folderId?: string,
    @Query('limit') limit?: string
  ): Promise<MailMessageListItem[]> {
    const parsedLimit = limit === undefined ? 50 : Number(limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      throw new BadRequestException('limit must be an integer between 1 and 100.');
    }
    return this.mailService.listMessages(principal, mailboxId, folderId, parsedLimit);
  }

  @Post(':mailboxId/messages/drafts')
  createDraft(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mailboxId') mailboxId: string,
    @Body() body: unknown
  ): Promise<DraftMessage> {
    const input = parseBody(CreateDraftSchema, body);
    return this.mailService.createDraft(principal, mailboxId, input);
  }

  @Patch(':mailboxId/messages/:messageId')
  updateMessage(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('mailboxId') mailboxId: string,
    @Param('messageId') messageId: string,
    @Body() body: unknown
  ): Promise<UpdatedMailMessage> {
    const input = parseBody(UpdateMessageSchema, body);
    return this.mailService.updateMessage(principal, mailboxId, messageId, input);
  }
}
