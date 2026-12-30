/**
 * Cloudinary constants shared by client widgets and server code.
 * Must stay free of server-only imports (no node:crypto, no secrets).
 */

/** Signed upload preset: Cloudinary rejects uploads to it without a server signature. */
export const SIGNED_UPLOAD_PRESET = 'latinterritory_signed'

/** Route that signs widget uploads for authenticated users. */
export const UPLOAD_SIGNATURE_ENDPOINT = '/api/uploads/sign'

export const UPLOAD_FOLDERS = ['avatars', 'businesses', 'events'] as const

export type UploadFolder = (typeof UPLOAD_FOLDERS)[number]
