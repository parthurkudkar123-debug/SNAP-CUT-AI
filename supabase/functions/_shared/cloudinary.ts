import { sha1Hex } from './crypto.ts';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  privateFolder: string;
}

export function getCloudinaryConfig(): CloudinaryConfig {
  const cloudName = Deno.env.get('CLOUDINARY_CLOUD_NAME')?.trim();
  const apiKey = Deno.env.get('CLOUDINARY_API_KEY')?.trim();
  const apiSecret = Deno.env.get('CLOUDINARY_API_SECRET')?.trim();
  const privateFolder = (Deno.env.get('CLOUDINARY_PRIVATE_FOLDER') || 'snapcut-private').trim().replace(/^\/+|\/+$/g, '');

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('SERVICE_UNAVAILABLE');
  }

  return { cloudName, apiKey, apiSecret, privateFolder };
}

export function buildSourcePublicId(config: CloudinaryConfig, ownerId: string, jobId: string): string {
  return `${config.privateFolder}/${ownerId}/${jobId}/source`;
}

export function buildResultPublicId(config: CloudinaryConfig, ownerId: string, jobId: string): string {
  return `${config.privateFolder}/${ownerId}/${jobId}/result`;
}

export async function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string,
): Promise<string> {
  const entries = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && String(params[k]) !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return await sha1Hex(`${entries}${apiSecret}`);
}

/**
 * Restricted signed upload config scoped exclusively to ONE private asset public_id.
 * Browser cannot choose another folder, public_id, resource_type, or delete assets.
 */
export async function createSignedUploadConfig(
  config: CloudinaryConfig,
  publicId: string,
  maxFileSizeBytes = 20971520,
) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedParams: Record<string, string | number> = {
    allowed_formats: 'png,jpg,jpeg,webp',
    overwrite: 0,
    public_id: publicId,
    timestamp,
    type: 'private',
  };

  const signature = await signCloudinaryParams(signedParams, config.apiSecret);

  return {
    upload_url: `https://api.cloudinary.com/v1_1/${config.cloudName}/image/upload`,
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    timestamp,
    signature,
    public_id: publicId,
    type: 'private',
    allowed_formats: 'png,jpg,jpeg,webp',
    overwrite: 0,
    max_file_size: maxFileSizeBytes,
  };
}

/**
 * Creates a short-lived signed Cloudinary private download URL (max 1 hour by default).
 * Works for private assets using Cloudinary's authenticated /image/download API endpoint.
 */
export async function createSignedPrivateDownloadUrl(
  config: CloudinaryConfig,
  publicId: string,
  options: {
    format?: 'png' | 'webp';
    ttlSeconds?: number;
    attachment?: boolean;
    filename?: string;
  } = {},
): Promise<string> {
  const ttl = Math.min(Math.max(options.ttlSeconds ?? 300, 60), 3600);
  const expiresAt = Math.floor(Date.now() / 1000) + ttl;
  const timestamp = Math.floor(Date.now() / 1000);

  const params: Record<string, string | number> = {
    expires_at: expiresAt,
    public_id: publicId,
    timestamp,
    type: 'private',
  };
  if (options.format) {
    params.format = options.format;
  }
  if (options.attachment) {
    params.attachment = 'true';
  }
  if (options.filename) {
    params.target_filename = options.filename;
  }

  const signature = await signCloudinaryParams(params, config.apiSecret);
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    query.set(k, String(v));
  }
  query.set('api_key', config.apiKey);
  query.set('signature', signature);

  return `https://api.cloudinary.com/v1_1/${config.cloudName}/image/download?${query.toString()}`;
}

export async function fetchPrivateAssetBytes(
  config: CloudinaryConfig,
  publicId: string,
  maxBytes = 20971520,
): Promise<Uint8Array> {
  const url = await createSignedPrivateDownloadUrl(config, publicId, { ttlSeconds: 120 });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('ASSET_OWNERSHIP_INVALID');
  }

  const contentLength = Number(res.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    throw new Error('FILE_TOO_LARGE');
  }

  const buffer = new Uint8Array(await res.arrayBuffer());
  if (buffer.byteLength > maxBytes) {
    throw new Error('FILE_TOO_LARGE');
  }
  if (buffer.byteLength === 0) {
    throw new Error('MALFORMED_IMAGE');
  }
  return buffer;
}

export async function destroyPrivateAsset(
  config: CloudinaryConfig,
  publicId: string,
): Promise<{ deleted: boolean; notFound: boolean }> {
  const timestamp = Math.floor(Date.now() / 1000);
  const params: Record<string, string | number> = {
    invalidate: 'true',
    public_id: publicId,
    timestamp,
    type: 'private',
  };
  const signature = await signCloudinaryParams(params, config.apiSecret);

  const body = new URLSearchParams();
  body.set('public_id', publicId);
  body.set('type', 'private');
  body.set('invalidate', 'true');
  body.set('timestamp', String(timestamp));
  body.set('api_key', config.apiKey);
  body.set('signature', signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/image/destroy`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    return { deleted: false, notFound: false };
  }

  const data = await res.json().catch(() => ({}));
  return {
    deleted: data?.result === 'ok',
    notFound: data?.result === 'not found',
  };
}
