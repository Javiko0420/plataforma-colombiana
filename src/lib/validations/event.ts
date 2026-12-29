import { z } from 'zod'

export const EVENT_UPDATE_ERROR = 'Los datos del evento no son válidos.'

/**
 * Fields an owner or moderator may edit on an event.
 *
 * Strict on purpose: Server Actions receive raw client input, so unknown keys
 * are rejected. Moderation, placement and ownership fields do not belong here.
 */
export const eventUpdateSchema = z.strictObject({
  title: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  eventDate: z
    .union([z.string(), z.date()])
    .refine((value) => !Number.isNaN(new Date(value).getTime()))
    .optional(),
  location: z.string().optional(),
  imageUrl: z.string().nullable().optional(),
  ticketLink: z.string().nullable().optional(),
  ticketPrice: z.number().nullable().optional(),
})

export type EventUpdateInput = z.infer<typeof eventUpdateSchema>
