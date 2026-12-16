import { supabase, must } from './supabase'

export const MAX_BYTES = 5 * 1024 * 1024
export const ALLOWED = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']

/** Detect the real type from file signature bytes - never trust the browser-supplied type. */
export async function sniffType(file: File): Promise<string | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const hex = Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('')
  if (hex.startsWith('89504e470d0a1a0a')) return 'image/png'
  if (hex.startsWith('ffd8ff')) return 'image/jpeg'
  if (hex.startsWith('474946383761') || hex.startsWith('474946383961')) return 'image/gif'
  if (hex.startsWith('52494646') && hex.slice(16, 24) === '57454250') return 'image/webp'
  if (hex.startsWith('25504446')) return 'application/pdf'
  return null
}

export interface AttachmentRow {
  id: string; project_id: string; dev_item_id: string | null; original_name: string; mime_type: string
  size_bytes: number; uploaded_by: string; client_visible: boolean; created_at: string; storage_path: string
}

export async function uploadAttachment(opts: { projectId: string; itemId?: string; moduleId?: string; file: File; clientVisible?: boolean }) {
  const { file } = opts
  if (file.size > MAX_BYTES) throw new Error('File is larger than 5 MB.')
  const type = await sniffType(file)
  if (!type || !ALLOWED.includes(type)) throw new Error('Only PNG, JPEG, GIF, WebP images and PDF files are allowed.')
  const path = `${opts.projectId}/${crypto.randomUUID()}` // generated name: the original name is never used as a path
  const up = await supabase.storage.from('attachments').upload(path, file, { contentType: type, upsert: false })
  if (up.error) throw new Error('Upload failed: ' + up.error.message)
  const ins = await supabase.from('attachments').insert({
    project_id: opts.projectId, dev_item_id: opts.itemId ?? null, module_id: opts.moduleId ?? null, storage_path: path,
    original_name: file.name.replace(/[\\/]/g, '_').slice(0, 200), mime_type: type, size_bytes: file.size,
    client_visible: opts.clientVisible ?? false,
  })
  if (ins.error) {
    await supabase.storage.from('attachments').remove([path])
    throw new Error('Could not save the attachment: ' + ins.error.message)
  }
}

/** Short-lived signed URL (60s), permission-checked by storage RLS at request time. */
export async function signedUrl(path: string, download?: string) {
  const r = await supabase.storage.from('attachments').createSignedUrl(path, 60, download ? { download } : undefined)
  return must(r).signedUrl
}
