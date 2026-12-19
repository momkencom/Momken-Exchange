import { NextRequest, NextResponse } from 'next/server';
import {
  evaluateTransportRules,
  isDangerousAttachment,
} from '@/packages/mail-core/src/index';
import { TransportRuleSimulateSchema } from '@/packages/validators/src/index';
import { authorizeRouteAccess } from '@/lib/auth-session';
import { getTenantDataset } from '@/lib/exchange-store';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = TransportRuleSimulateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid rule simulation payload' },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const rbac = await authorizeRouteAccess({
      req,
      organizationId: input.organizationId,
      allowedRoles: ['ORG_ADMIN', 'SECURITY_AUDITOR'],
      enforceCsrf: true,
    });
    if (!rbac.ok) {
      return NextResponse.json({ error: rbac.error }, { status: rbac.status });
    }

    const dataset = await getTenantDataset(input.organizationId);
    if (!dataset) {
      return NextResponse.json({ error: 'Tenant organization not found' }, { status: 404 });
    }

    const dangerousAttachments = input.attachmentNames.filter((name) =>
      isDangerousAttachment(name)
    );
    let spamScore = 0;
    const reasons: string[] = [];
    if (input.spfResult === 'fail') {
      spamScore += 4.5;
      reasons.push('SPF failure (+4.5)');
    } else if (input.spfResult === 'softfail') {
      spamScore += 2.0;
      reasons.push('SPF softfail (+2.0)');
    }
    if (input.dkimResult === 'fail') {
      spamScore += 4.0;
      reasons.push('DKIM failure (+4.0)');
    }
    if (input.dmarcResult === 'fail') {
      spamScore += 5.0;
      reasons.push('DMARC failure (+5.0)');
    }
    if (dangerousAttachments.length > 0) {
      spamScore += 6.0;
      reasons.push(`Executable attachment detected (${dangerousAttachments.join(', ')})`);
    }

    const evaluated = evaluateTransportRules({
      subject: input.subject,
      senderAddress: input.envelopeFrom,
      direction: input.direction,
      authSignals: {
        spf: input.spfResult,
        dkim: input.dkimResult,
        dmarc: input.dmarcResult,
        spamScore,
        quarantineRecommended: spamScore >= 5 || dangerousAttachments.length > 0,
        reasons,
      },
      rules: dataset.ruleDescriptors,
    });

    const verdict = evaluated.rejected
      ? 'REJECTED'
      : evaluated.targetFolder === 'JUNK'
        ? 'QUARANTINED'
        : 'DELIVERED';

    return NextResponse.json({
      verdict,
      targetFolder: evaluated.targetFolder,
      resultingSubject: evaluated.subject,
      rejectReason: evaluated.rejectReason,
      matchedRuleNames: evaluated.appliedRuleNames,
      spamScore,
      signalReasons: reasons,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Transport rule simulation failed' },
      { status: 500 }
    );
  }
}
