async function request(method, url, body, isForm) {
  const opts = { method, credentials: 'include', headers: {} };
  if (body !== undefined) {
    if (isForm) opts.body = body;
    else {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  const res = await fetch(url, opts);
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) {
    const err = new Error(data.error || data.errors?.[0]?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  config: () => request('GET', '/api/config'),
  me: () => request('GET', '/api/auth/me'),
  googleLogin: (credential) => request('POST', '/api/auth/google', { credential }),
  devLogin: (email) => request('POST', '/api/auth/dev', { email }),
  logout: () => request('POST', '/api/auth/logout', {}),
  submit: (formData) => request('POST', '/api/submissions', formData, true),
  list: () => request('GET', '/api/submissions'),
  get: (id) => request('GET', `/api/submissions/${id}`),
  update: (id, patch) => request('PATCH', `/api/submissions/${id}`, patch),
  draft: (id) => request('POST', `/api/submissions/${id}/draft`, {}),
  adminSettings: () => request('GET', '/api/admin/settings'),
  saveNames: (names) => request('PUT', '/api/admin/names', { names }),
  photoUrl: (id, photoId, download) =>
    window.__demoPhotoUrl?.(id, photoId) || `/api/submissions/${id}/photos/${photoId}${download ? '?download=1' : ''}`,
};
