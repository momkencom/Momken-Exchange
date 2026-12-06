import { describe, expect, it } from 'bun:test';
import { CreateDraftSchema, UpdateMessageSchema } from '@vanguard/validators';

describe('mail request validation', () => {
  it('accepts a draft with normalized email recipients and defaults', () => {
    const result = CreateDraftSchema.safeParse({
      to: [' RECIPIENT@example.test '],
      subject: '  Draft subject  ',
      bodyText: 'Draft body',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.to).toEqual(['RECIPIENT@example.test']);
      expect(result.data.cc).toEqual([]);
      expect(result.data.importance).toBe('NORMAL');
      expect(result.data.subject).toBe('Draft subject');
    }
  });

  it('rejects invalid recipient addresses and oversized recipient lists', () => {
    expect(CreateDraftSchema.safeParse({
      to: ['not-an-email'],
    }).success).toBe(false);

    expect(CreateDraftSchema.safeParse({
      to: Array.from({ length: 101 }, (_, index) => `user${index}@example.test`),
    }).success).toBe(false);
  });

  it('requires at least one valid message update property', () => {
    expect(UpdateMessageSchema.safeParse({}).success).toBe(false);
    expect(UpdateMessageSchema.safeParse({ isRead: true }).success).toBe(true);
    expect(UpdateMessageSchema.safeParse({ flagged: false }).success).toBe(true);
    expect(UpdateMessageSchema.safeParse({ isRead: 'yes' }).success).toBe(false);
  });
});
