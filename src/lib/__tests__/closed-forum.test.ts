// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  forum: { findUnique: vi.fn() },
  forumPost: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  forumComment: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  user: { findUnique: vi.fn(), update: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({ prisma: mocks }))
vi.mock('@/lib/get-auth-user', () => ({ getAuthUserId: async () => 'reader' }))
vi.mock('@/lib/moderation', () => ({ moderatePost: async () => {}, moderateComment: async () => {} }))
vi.mock('@/lib/logger', () => {
  const logger = { error: vi.fn(), warn: vi.fn(), info: vi.fn() }
  return { default: logger, logger, ErrorLogger: { logError: vi.fn() } }
})

import { POST as createPost } from '@/app/api/forums/[id]/posts/route'
import { POST as createComment } from '@/app/api/posts/[id]/comments/route'
import { POST as likePost } from '@/app/api/posts/[id]/like/route'
import { POST as likeComment } from '@/app/api/comments/[id]/like/route'

const actions = [
  ['posting', createPost],
  ['commenting', createComment],
  ['liking a post', likePost],
  ['liking a comment', likeComment],
] as const

function send(route: (typeof actions)[number][1]) {
  const request = new NextRequest('http://localhost/api/x', {
    method: 'POST',
    body: JSON.stringify({ content: 'Hola a todos' }),
  })
  return route(request, { params: Promise.resolve({ id: 'target' }) })
}

const writes = () => [
  mocks.forumPost.create,
  mocks.forumPost.update,
  mocks.forumComment.create,
  mocks.forumComment.update,
  mocks.user.update,
]

function forumIs(isActive: boolean) {
  mocks.forum.findUnique.mockResolvedValue({ isActive })
  mocks.forumPost.findUnique.mockResolvedValue({ isDeleted: false, forum: { isActive } })
  mocks.forumComment.findUnique.mockResolvedValue({ post: { forum: { isActive } } })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.user.findUnique.mockResolvedValue({ isBanned: false, nickname: 'reader' })
  for (const model of [mocks.forumPost, mocks.forumComment]) {
    model.create.mockResolvedValue({ id: 'new', authorId: 'author' })
    model.update.mockResolvedValue({ id: 'target', authorId: 'author', likesCount: 1 })
  }
})

describe.each(actions)('%s', (_name, route) => {
  it('is refused with 409 and changes nothing once the forum closes', async () => {
    forumIs(false)

    const response = await send(route)

    expect(response.status).toBe(409)
    expect((await response.json()).error.message).toBe('Este foro ya está cerrado.')
    for (const write of writes()) expect(write).not.toHaveBeenCalled()
  })

  it('still works while the forum is open', async () => {
    forumIs(true)

    expect((await send(route)).ok).toBe(true)
  })
})

describe.each([
  ['post', likePost],
  ['comment', likeComment],
] as const)('liking a missing %s', (_name, route) => {
  it('answers 404', async () => {
    mocks.forumPost.findUnique.mockResolvedValue(null)
    mocks.forumComment.findUnique.mockResolvedValue(null)

    expect((await send(route)).status).toBe(404)
    expect(mocks.user.update).not.toHaveBeenCalled()
  })
})
