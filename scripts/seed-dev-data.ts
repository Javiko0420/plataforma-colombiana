import type { Prisma } from '@prisma/client'
import { LEGAL_VERSIONS } from '../src/lib/legal'

/**
 * Synthetic content for the development database (local and Vercel Preview).
 * Pure data: nothing here connects to a database. See seed-dev.ts.
 */

export const SEED_ID_PREFIX = 'seed-'

export interface SeedTarget {
  userCount: number
  /** Users whose id starts with SEED_ID_PREFIX; generated ids never do. */
  seedUserCount: number
}

/**
 * Only an empty database, or one this script already seeded, is a valid target.
 * Production has users and no seed accounts, so it is refused without relying on
 * host names or environment variables being configured correctly.
 */
export function getSeedTargetProblem({ userCount, seedUserCount }: SeedTarget): string | null {
  if (userCount === 0 || seedUserCount > 0) return null
  return `The database already has ${userCount} users and was not created by this script.`
}

// CreateManyInput holds only scalar columns, so one row works for create and update.
type Row<T> = T & { id: string }

export interface SeedData {
  users: Row<Prisma.UserCreateManyInput>[]
  businesses: Row<Prisma.BusinessCreateManyInput>[]
  reviews: Row<Prisma.ReviewCreateManyInput>[]
  jobOffers: Row<Prisma.JobOfferCreateManyInput>[]
  events: Row<Prisma.EventCreateManyInput>[]
  forums: Row<Prisma.ForumCreateManyInput>[]
  forumPosts: Row<Prisma.ForumPostCreateManyInput>[]
  forumComments: Row<Prisma.ForumCommentCreateManyInput>[]
  reports: Row<Prisma.ReportCreateManyInput>[]
}

const DAY_MS = 24 * 60 * 60 * 1000

// Rows spell out the columns that moderation and admin tools change, even when
// they match the schema default, so that running the seed again resets them.
const CLEAN_REVIEW = { status: 'VISIBLE', reportCount: 0 } as const
const CLEAN_FORUM_CONTENT = {
  isEdited: false,
  isDeleted: false,
  deletedAt: null,
  isFlagged: false,
  flagReason: null,
  likesCount: 0,
  reportsCount: 0,
} as const

export function buildSeedData(now: Date, passwordHash: string): SeedData {
  const daysFromNow = (days: number): Date => new Date(now.getTime() + days * DAY_MS)

  /** Event dates are wall-clock times stored as UTC; see src/lib/event-time.ts. */
  const eventAt = (days: number, hour: number): Date => {
    const date = daysFromNow(days)
    date.setUTCHours(hour, 0, 0, 0)
    return date
  }

  const user = (
    key: string,
    name: string,
    email: string,
    role: 'USER' | 'BUSINESS_OWNER' | 'MODERATOR' | 'ADMIN',
  ): SeedData['users'][number] => ({
    id: `seed-${key}`,
    name,
    email,
    nickname: `seed_${key}`,
    role,
    password: passwordHash,
    // Complete profile: without it the app redirects to /perfil/completar.
    emailVerified: now,
    dateOfBirth: new Date('1990-01-15T00:00:00.000Z'),
    contractAcceptedAt: now,
    contractVersion: LEGAL_VERSIONS.contract,
    termsVersion: LEGAL_VERSIONS.terms,
    privacyVersion: LEGAL_VERSIONS.privacy,
    // Running the seed again also unlocks the accounts.
    isActive: true,
    isBanned: false,
    reputation: 0,
    loginAttempts: 0,
    lockedUntil: null,
  })

  // Phone numbers come from the range ACMA reserves for fictional use.
  const business = (
    key: string,
    name: string,
    category: string,
    city: string,
    state: string,
    description: string,
    extra: Partial<SeedData['businesses'][number]> = {},
  ): SeedData['businesses'][number] => ({
    id: `seed-business-${key}`,
    slug: `seed-${key}`,
    name,
    category,
    city,
    state,
    description,
    phone: '0491 570 006',
    email: `${key}@example.com`,
    images: [],
    ownerId: 'seed-owner',
    isActive: true,
    isVerified: false,
    plan: 'FREE',
    ranking: 0,
    adminNotes: null,
    moderationStatus: 'APPROVED',
    ...extra,
  })

  const job = (
    key: string,
    title: string,
    category: string,
    location: string,
    jobType: string,
    hourlyRate: number,
    expiresInDays: number,
    description: string,
  ): SeedData['jobOffers'][number] => ({
    id: `seed-job-${key}`,
    title,
    category,
    location,
    jobType,
    hourlyRate,
    description,
    email: 'empleos@example.com',
    expiresAt: daysFromNow(expiresInDays),
    deletedAt: null,
    isVerified: false,
    reportCount: 0,
    userId: 'seed-owner',
  })

  const event = (
    key: string,
    title: string,
    category: string,
    location: string,
    eventDate: Date,
    ticketPrice: number | null,
    description: string,
  ): SeedData['events'][number] => ({
    id: `seed-event-${key}`,
    title,
    category,
    location,
    eventDate,
    ticketPrice,
    ticketLink: ticketPrice === null ? null : 'https://example.com/entradas',
    description,
    isHidden: false,
    ranking: 0,
    userId: 'seed-owner',
  })

  const forum = (
    key: string,
    name: string,
    topic: 'DAILY_1' | 'DAILY_2',
    description: string,
  ): SeedData['forums'][number] => ({
    id: `seed-forum-${key}`,
    slug: `seed-${key}`,
    name,
    topic,
    description,
    startDate: now,
    // The renewal cron only runs in production, so these rooms stay open longer.
    endDate: daysFromNow(30),
    isActive: true,
    isArchived: false,
  })

  return {
    users: [
      // canAccessAdmin requires a corporate domain for staff roles.
      user('admin', 'Admin de prueba', 'seed-admin@latinterritory.com', 'ADMIN'),
      user('moderator', 'Moderación de prueba', 'seed-moderator@latinterritory.com', 'MODERATOR'),
      user('owner', 'Camila Prueba', 'owner@example.com', 'BUSINESS_OWNER'),
      user('user', 'Andrés Prueba', 'user@example.com', 'USER'),
      user('user2', 'Lucía Prueba', 'user2@example.com', 'USER'),
    ],
    businesses: [
      business('arepas-del-rio', 'Arepas del Río (prueba)', 'GASTRONOMIA', 'Brisbane', 'QLD',
        'Arepas, empanadas y jugos naturales. Negocio ficticio para desarrollo.',
        { ranking: 1, plan: 'SPONSOR', isVerified: true }),
      business('cafe-la-montana', 'Café La Montaña (prueba)', 'GASTRONOMIA', 'Melbourne', 'VIC',
        'Café de origen y pandebono recién hecho. Negocio ficticio para desarrollo.',
        { isVerified: true }),
      business('taller-caribe', 'Taller Caribe (prueba)', 'ARTESANIAS', 'Sydney', 'NSW',
        'Mochilas, sombreros y tejidos hechos a mano. Negocio ficticio para desarrollo.'),
      business('soluciones-andinas', 'Soluciones Andinas (prueba)', 'TECNOLOGIA', 'Gold Coast', 'QLD',
        'Páginas web y soporte para pequeñas empresas. Negocio ficticio para desarrollo.'),
      business('pendiente-revision', 'Negocio por revisar (prueba)', 'SERVICIOS', 'Brisbane', 'QLD',
        'Negocio ficticio pendiente de moderación.', { moderationStatus: 'PENDING' }),
    ],
    reviews: [
      { ...CLEAN_REVIEW, id: 'seed-review-1', businessId: 'seed-business-arepas-del-rio', userId: 'seed-user', rating: 5,
        comment: 'Muy buena atención y las arepas llegaron calientes.' },
      { ...CLEAN_REVIEW, id: 'seed-review-2', businessId: 'seed-business-arepas-del-rio', userId: 'seed-user2', rating: 4,
        comment: 'Rico todo, aunque el fin de semana hay fila.' },
      { ...CLEAN_REVIEW, id: 'seed-review-3', businessId: 'seed-business-cafe-la-montana', userId: 'seed-user', rating: 5,
        comment: 'El mejor pandebono que he probado en Melbourne.' },
    ],
    jobOffers: [
      job('barista', 'Barista con experiencia (prueba)', 'HOSTELERIA', 'Melbourne', 'Part-time', 32, 20,
        'Oferta ficticia: turnos de mañana, de martes a sábado.'),
      job('frontend', 'Frontend Developer (prueba)', 'TECNOLOGIA', 'Remoto', 'Contract', 75, 25,
        'Oferta ficticia: proyecto de seis meses con React y TypeScript.'),
      job('obra', 'Ayudante de construcción (prueba)', 'CONSTRUCCION', 'Brisbane', 'Full-time', 38, 15,
        'Oferta ficticia: se requiere White Card vigente.'),
      job('ventas', 'Asesor de ventas (prueba)', 'VENTAS', 'Sydney', 'Full-time', 34, 28,
        'Oferta ficticia: atención a clientes en español e inglés.'),
      job('vencida', 'Oferta vencida (prueba)', 'MARKETING', 'Gold Coast', 'Freelance', 45, -5,
        'Oferta ficticia que ya expiró; no debe aparecer en el listado público.'),
    ],
    events: [
      event('salsa', 'Noche de salsa (prueba)', 'FIESTA', 'West End, Brisbane', eventAt(7, 20), 25,
        'Evento ficticio con clase para principiantes incluida.'),
      event('festival', 'Festival de sabores (prueba)', 'FESTIVAL', 'Darling Harbour, Sydney', eventAt(14, 11), null,
        'Evento ficticio con comida, música y actividades para niños.'),
      event('networking', 'Encuentro de emprendedores (prueba)', 'NETWORKING', 'Docklands, Melbourne', eventAt(21, 18), 10,
        'Evento ficticio para conectar negocios latinos.'),
      event('cine', 'Ciclo de cine latino (prueba)', 'CULTURAL', 'New Farm, Brisbane', eventAt(35, 19), 15,
        'Evento ficticio con tres películas y conversatorio.'),
      event('pasado', 'Evento pasado (prueba)', 'CONCIERTO', 'Fortitude Valley, Brisbane', eventAt(-10, 20), 40,
        'Evento ficticio que ya ocurrió; no debe aparecer entre los próximos.'),
    ],
    forums: [
      forum('sala-general', 'Sala general (prueba)', 'DAILY_1', 'Conversación general de la comunidad.'),
      forum('sala-tramites', 'Trámites y vida diaria (prueba)', 'DAILY_2', 'Vivienda, visas, estudio y trabajo.'),
    ],
    forumPosts: [
      { ...CLEAN_FORUM_CONTENT, id: 'seed-post-1', forumId: 'seed-forum-sala-general', authorId: 'seed-user', likesCount: 6,
        content: '¿Dónde consiguen buena panela y harina de maíz en Brisbane?' },
      { ...CLEAN_FORUM_CONTENT, id: 'seed-post-2', forumId: 'seed-forum-sala-general', authorId: 'seed-user2', likesCount: 3,
        content: 'Estamos armando un partido de fútbol los domingos. ¿Quién se apunta?' },
      { ...CLEAN_FORUM_CONTENT, id: 'seed-post-3', forumId: 'seed-forum-sala-tramites', authorId: 'seed-owner', likesCount: 4,
        content: '¿Qué documentos les pidieron para arrendar su primer apartamento?' },
    ],
    forumComments: [
      { ...CLEAN_FORUM_CONTENT, id: 'seed-comment-1', postId: 'seed-post-1', authorId: 'seed-user2',
        content: 'En los mercados del fin de semana casi siempre hay.' },
      { ...CLEAN_FORUM_CONTENT, id: 'seed-comment-2', postId: 'seed-post-1', authorId: 'seed-owner',
        content: 'También se consigue en tiendas latinas en línea.' },
      { ...CLEAN_FORUM_CONTENT, id: 'seed-comment-3', postId: 'seed-post-3', authorId: 'seed-user',
        content: 'A mí me pidieron identificación, ingresos y una referencia.' },
    ],
    // Pending reports so the moderation views have something to review.
    reports: [
      { id: 'seed-report-job', reason: 'MISINFORMATION', status: 'PENDING', reviewedBy: null, reviewNote: null, reporterId: 'seed-user',
        jobOfferId: 'seed-job-ventas', details: 'Reporte ficticio: el salario no coincide con lo ofrecido.' },
      { id: 'seed-report-event', reason: 'SPAM', status: 'PENDING', reviewedBy: null, reviewNote: null, reporterId: 'seed-user2',
        eventId: 'seed-event-networking', details: 'Reporte ficticio: evento publicado varias veces.' },
    ],
  }
}
