/**
 * Forum Renewal Cron Job
 * Runs daily at 23:59 Australia/Brisbane time (13:59 UTC)
 * Archives active forums and creates new ones for the next day.
 * Permanent deletion after the retention period is handled by the
 * purge-forum-content cron.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { isAuthorizedCronRequest } from '@/lib/cron-auth';
import { getForumDay } from '@/lib/forum-schedule';
import { ForumTopic } from '@prisma/client';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 60 seconds for Vercel

const DAY_MS = 24 * 60 * 60 * 1000;

const DAILY_FORUMS = [
  {
    topic: ForumTopic.DAILY_1,
    slugPrefix: 'daily-1',
    name: 'Foro Diario 1',
    description: 'Foro general para discusiones diarias sobre Colombia y la comunidad.',
  },
  {
    topic: ForumTopic.DAILY_2,
    slugPrefix: 'daily-2',
    name: 'Foro Diario 2',
    description: 'Segundo foro para temas variados y conversaciones alternativas.',
  },
];

/**
 * GET /api/cron/renew-forums (Vercel Cron) — POST for manual runs
 * Archive old forums and create new daily forums
 */
async function renewForums(request: NextRequest): Promise<NextResponse> {
  if (!isAuthorizedCronRequest(request)) {
    logger.warn('Unauthorized cron job attempt', {
      ip: request.headers.get('x-forwarded-for'),
    });
    return NextResponse.json(
      { success: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const now = new Date();
    const day = getForumDay(now);
    const newForums = DAILY_FORUMS.map((forum) => ({
      ...forum,
      slug: `${forum.slugPrefix}-${day.date}`,
    }));

    // All or nothing: a failure must never leave the site without open forums.
    const result = await prisma.$transaction(async (tx) => {
      // A repeated run would archive the forums it had just opened.
      const existing = await tx.forum.count({
        where: { slug: { in: newForums.map((forum) => forum.slug) } },
      });
      if (existing > 0) return null;

      const previous = await tx.forum.findMany({
        where: { isActive: true },
        select: { topic: true, name: true, description: true },
      });

      // Forums left open past their end (renewal was not running) really end
      // now. The purge counts its retention period from endDate.
      await tx.forum.updateMany({
        where: { isActive: true, endDate: { lt: new Date(now.getTime() - DAY_MS) } },
        data: { endDate: now },
      });

      const archived = await tx.forum.updateMany({
        where: { isActive: true },
        data: { isActive: false, isArchived: true },
      });

      const created: { id: string; topic: ForumTopic; slug: string }[] = [];
      for (const { topic, slug, name, description } of newForums) {
        // Carry over names and descriptions customized by the admins
        const last = previous.find((forum) => forum.topic === topic);
        const forum = await tx.forum.create({
          data: {
            name: last?.name || name,
            description: last?.description || description,
            slug,
            topic,
            startDate: day.startDate,
            endDate: day.endDate,
            isActive: true,
            isArchived: false,
          },
        });
        created.push({ id: forum.id, topic: forum.topic, slug: forum.slug });
      }

      return { forumsArchived: archived.count, created };
    });

    if (!result) {
      logger.info('Forums already renewed', { date: day.date });
      return NextResponse.json({
        success: true,
        message: 'Forums already renewed',
        timestamp: now.toISOString(),
      });
    }

    logger.info('Renewed daily forums', {
      date: day.date,
      forumsArchived: result.forumsArchived,
    });
    return NextResponse.json({
      success: true,
      data: result,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    logger.error('Error in forum renewal cron job', { error });
    return NextResponse.json(
      { success: false, error: 'Failed to renew forums' },
      { status: 500 }
    );
  }
}

export { renewForums as GET, renewForums as POST };
