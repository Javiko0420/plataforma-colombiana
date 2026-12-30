import { Prisma } from '@prisma/client'
import { describe, expect, it } from 'vitest'
import { canAccessAdmin } from '../../src/lib/admin-policy'
import {
  businessCategoryValues,
  eventCategoryValues,
  jobCategoryValues,
} from '../../src/lib/constants/categories'
import { buildSeedData, getSeedTargetProblem, SEED_ID_PREFIX } from '../seed-dev-data'

const NOW = new Date('2026-12-30T02:00:00.000Z')
const HASH = 'synthetic-hash'
const data = buildSeedData(NOW, HASH)
const tables: { id: string }[][] = Object.values(data)

describe('getSeedTargetProblem', () => {
  it('refuses a database that has users but was never seeded', () => {
    expect(getSeedTargetProblem({ userCount: 1, seedUserCount: 0 })).toMatch(/users/)
  })

  it('accepts an empty database and one seeded before', () => {
    expect(getSeedTargetProblem({ userCount: 0, seedUserCount: 0 })).toBeNull()
    expect(getSeedTargetProblem({ userCount: 12, seedUserCount: 1 })).toBeNull()
  })
})

describe('buildSeedData', () => {
  // Running the seed again only resets the columns a row spells out.
  it.each([
    ['User', data.users],
    ['Business', data.businesses],
    ['Review', data.reviews],
    ['JobOffer', data.jobOffers],
    ['Event', data.events],
    ['Forum', data.forums],
    ['ForumPost', data.forumPosts],
    ['ForumComment', data.forumComments],
    ['Report', data.reports],
  ])('resets every %s column that has a fixed default or marks a deletion', (name, rows) => {
    const model = Prisma.dmmf.datamodel.models.find((candidate) => candidate.name === name)
    const columns = (model?.fields ?? [])
      .filter((field) => (field.hasDefaultValue && typeof field.default !== 'object') || field.name === 'deletedAt')
      .map((field) => field.name)
    expect(columns.length).toBeGreaterThan(0)
    for (const row of rows) expect(Object.keys(row)).toEqual(expect.arrayContaining(columns))
  })

  it('gives every row a unique id that marks it as synthetic', () => {
    for (const rows of tables) {
      const ids = rows.map((row) => row.id)
      expect(ids.length).toBeGreaterThan(0)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids.every((id) => id.startsWith(SEED_ID_PREFIX))).toBe(true)
    }
  })

  it('only grants admin access to the staff accounts', () => {
    const staff = data.users.filter((user) => canAccessAdmin(user)).map((user) => user.id)
    expect(staff).toEqual(['seed-admin', 'seed-moderator'])
  })

  it('never uses an address that could reach a real person', () => {
    const emails = [
      ...data.users.filter((user) => !canAccessAdmin(user)).map((user) => user.email),
      ...data.businesses.map((business) => business.email),
      ...data.jobOffers.flatMap((job) => (job.email ? [job.email] : [])),
    ]
    expect(emails.every((email) => email.endsWith('@example.com'))).toBe(true)
  })

  it('stores the password hash it was given', () => {
    expect(data.users.every((user) => user.password === HASH)).toBe(true)
  })

  it('uses the canonical categories of each vertical', () => {
    expect(data.businesses.every((b) => businessCategoryValues.some((c) => c === b.category))).toBe(true)
    expect(data.events.every((e) => eventCategoryValues.some((c) => c === e.category))).toBe(true)
    expect(data.jobOffers.every((j) => jobCategoryValues.some((c) => c === j.category))).toBe(true)
  })

  it('covers current and expired content relative to the run date', () => {
    for (const dates of [
      data.events.map((event) => new Date(event.eventDate)),
      data.jobOffers.map((job) => new Date(job.expiresAt)),
    ]) {
      expect(dates.filter((date) => date > NOW).length).toBeGreaterThanOrEqual(3)
      expect(dates.some((date) => date < NOW)).toBe(true)
    }
  })

  it('only references rows that are part of the seed', () => {
    const ids = new Set(tables.flatMap((rows) => rows.map((row) => row.id)))
    const references = [
      ...data.businesses.map((row) => row.ownerId),
      ...data.reviews.flatMap((row) => [row.businessId, row.userId]),
      ...data.jobOffers.map((row) => row.userId),
      ...data.events.map((row) => row.userId),
      ...data.forumPosts.flatMap((row) => [row.forumId, row.authorId]),
      ...data.forumComments.flatMap((row) => [row.postId, row.authorId]),
      ...data.reports.flatMap((row) => [row.reporterId, row.jobOfferId, row.eventId]),
    ].filter((id): id is string => typeof id === 'string')
    expect(references.filter((id) => !ids.has(id))).toEqual([])
  })
})
