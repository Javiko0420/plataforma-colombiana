/**
 * Fills the development database (local and Vercel Preview) with synthetic data.
 *
 *   npm run db:seed             # dry run: checks the target, writes nothing
 *   npm run db:seed -- --apply  # writes the data
 *
 * Needs SEED_PASSWORD (12+ characters): the password of every seed account.
 * Safe to run again: it resets the content and moderation state of the
 * seed rows and leaves everything else alone.
 */

import { PrismaClient } from '@prisma/client'
import { withConnectionDefaults } from '../src/lib/database-url'
import { PasswordSecurity } from '../src/lib/password-security'
import { buildSeedData, getSeedTargetProblem, SEED_ID_PREFIX } from './seed-dev-data'

const MIN_PASSWORD_LENGTH = 12

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply')
  const databaseUrl = withConnectionDefaults(process.env.DATABASE_URL)
  if (!databaseUrl) throw new Error('DATABASE_URL is not set.')

  const prisma = new PrismaClient({ datasourceUrl: databaseUrl, log: [] })
  try {
    const [userCount, seedUserCount] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { id: { startsWith: SEED_ID_PREFIX } } }),
    ])
    console.log(`Target: ${new URL(databaseUrl).hostname} (${userCount} users)`)

    const problem = getSeedTargetProblem({ userCount, seedUserCount })
    if (problem) throw new Error(`Refusing to seed. ${problem}`)

    if (!apply) {
      console.log('Dry run: the target is valid and nothing was written. Add --apply to write.')
      return
    }

    const password = process.env.SEED_PASSWORD ?? ''
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Set SEED_PASSWORD with at least ${MIN_PASSWORD_LENGTH} characters.`)
    }

    const data = buildSeedData(new Date(), await PasswordSecurity.hashPassword(password))

    // Parents before children; one transaction, so a failure leaves no partial seed.
    await prisma.$transaction([
      ...data.users.map((row) => prisma.user.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.businesses.map((row) => prisma.business.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.reviews.map((row) => prisma.review.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.jobOffers.map((row) => prisma.jobOffer.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.events.map((row) => prisma.event.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.forums.map((row) => prisma.forum.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.forumPosts.map((row) => prisma.forumPost.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.forumComments.map((row) => prisma.forumComment.upsert({ where: { id: row.id }, create: row, update: row })),
      ...data.reports.map((row) => prisma.report.upsert({ where: { id: row.id }, create: row, update: row })),
    ])

    for (const [name, rows] of Object.entries(data)) console.log(`  ${name}: ${rows.length}`)
    console.log(`Done. Accounts: ${data.users.map((user) => user.email).join(', ')}`)
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Seed failed.')
  process.exitCode = 1
})
