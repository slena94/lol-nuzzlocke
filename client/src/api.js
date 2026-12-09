async function req(method, url, body) {
  let res;
  try {
    res = await fetch(`/api${url}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(
      import.meta.env.DEV
        ? 'Le serveur du site ne répond pas. Vérifiez que « npm run dev » tourne toujours dans le terminal.'
        : 'Le site ne répond pas. Vérifiez votre connexion, ou réessayez dans quelques secondes (le serveur se réveille peut-être).',
    );
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  // Session expirée ou déconnectée ailleurs : l'application repasse sur l'écran de connexion.
  if (res.status === 401 && data.code === 'AUTH_REQUIRED' && !url.startsWith('/auth/')) window.dispatchEvent(new Event('auth:expired'));
  if (!res.ok)
    throw new Error(
      data.error ?? (res.status >= 500 ? import.meta.env.DEV ? `Le serveur API ne répond pas (erreur ${res.status}). Regardez le terminal où tourne « npm run dev ».` : `Erreur du serveur (${res.status}). Réessayez dans un instant.` : `Erreur ${res.status}`),
    );
  return data;
}

export const api = {
  config: () => req('GET', '/config'),
  me: () => req('GET', '/auth/me'),
  register: (body) => req('POST', '/auth/register', body),
  login: (body) => req('POST', '/auth/login', body),
  logout: () => req('POST', '/auth/logout'),
  changePassword: (body) => req('POST', '/auth/password', body),
  deleteAccount: (password) => req('DELETE', '/auth/me', { password }),
  forgot: (email) => req('POST', '/auth/forgot', { email }),
  reset: (token, password) => req('POST', '/auth/reset', { token, password }),
  recover: (body) => req('POST', '/auth/recover', body),
  newRecoveryCode: (password) => req('POST', '/auth/recovery-code', { password }),
  getInvite: () => req('GET', '/admin/invite'),
  updateProfile: (body) => req('PATCH', '/auth/me', body),
  leaderboard: (scope) => req('GET', `/leaderboard?scope=${scope}`),
  setInvite: (code) => req('PUT', '/admin/invite', { code }),
  champions: () => req('GET', '/champions'),
  runs: () => req('GET', '/runs'),
  run: (id) => req('GET', `/runs/${id}`),
  createRun: (body) => req('POST', '/runs', body),
  deleteRun: (id) => req('DELETE', `/runs/${id}`),
  chooseStarter: (id, championId) => req('POST', `/runs/${id}/starter`, { championId }),
  sync: (id) => req('POST', `/runs/${id}/sync`),
  spin: (id) => req('POST', `/runs/${id}/capture/spin`),
  resolve: (id, body) => req('POST', `/runs/${id}/capture/resolve`, body),
  rename: (id, uid, nickname) => req('PATCH', `/runs/${id}/champions/${uid}`, { nickname }),
  abandon: (id) => req('POST', `/runs/${id}/abandon`),
  simulate: (id, body) => req('POST', `/runs/${id}/simulate`, body),
  pokedex: () => req('GET', '/pokedex'),
};
