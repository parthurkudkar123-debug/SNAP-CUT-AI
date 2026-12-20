import { supabase, isSupabaseConfigured } from './supabase';

export class ApiError extends Error {
  constructor(code, message, status = 0, extra = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

export async function callEdgeFunction(name, options = {}) {
  if (!isSupabaseConfigured || !supabase) {
    throw new ApiError(
      'SERVICE_UNAVAILABLE',
      'Supabase is not configured in this environment. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
      503,
    );
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL.trim().replace(/\/+$/, '');
  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY.trim();

  const headers = {
    apikey: anonKey,
    ...(options.headers || {}),
  };

  if (options.requireAuth !== false) {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      throw new ApiError('UNAUTHORIZED', 'Sign in with a verified email account to continue.', 401);
    }
    headers.Authorization = `Bearer ${token}`;
  }

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
      method: options.method || 'POST',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      'SERVICE_UNAVAILABLE',
      'Unable to reach the backend service. Check your connection and try again.',
      503,
    );
  }

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      data?.error_code || 'INTERNAL_ERROR',
      data?.message || 'The request could not be completed. Try again.',
      res.status,
      data,
    );
  }

  return data;
}

/**
 * Uploads directly to Cloudinary using the restricted signed upload configuration
 * returned by the create-job Edge Function. Reports measured byte progress only.
 */
export function uploadToCloudinarySigned(uploadConfig, file, onProgress) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('api_key', uploadConfig.api_key);
    formData.append('timestamp', String(uploadConfig.timestamp));
    formData.append('signature', uploadConfig.signature);
    formData.append('public_id', uploadConfig.public_id);
    formData.append('type', uploadConfig.type || 'private');
    formData.append('allowed_formats', uploadConfig.allowed_formats || 'png,jpg,jpeg,webp');
    formData.append('overwrite', String(uploadConfig.overwrite ?? 0));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadConfig.upload_url);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(event.loaded, event.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText);
          resolve(parsed);
        } catch {
          reject(new ApiError('UPLOAD_FAILED', 'Upload finished, but the storage response could not be read.'));
        }
      } else {
        reject(new ApiError('UPLOAD_FAILED', 'Image upload failed. Check your connection and try again.', xhr.status));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError('UPLOAD_FAILED', 'Network error while uploading the image. Try again.'));
    };

    xhr.send(formData);
  });
}
