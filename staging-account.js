(() => {
  const status = document.getElementById('account-status');
  const recovery = document.getElementById('recover');
  const passwordForm = document.getElementById('set-password');
  const link = new URLSearchParams(location.hash.slice(1));
  const type = link.get('type');
  let tokenHash = link.get('token_hash');
  let accessToken = null;
  let busy = false;

  // Remove the secret from the address bar before the visitor interacts.
  if (location.hash || location.search) history.replaceState(null, '', location.pathname);

  async function authRequest(path, method, body, token) {
    const headers = { apikey: authConfig.key, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    return fetch(authConfig.origin + '/auth/v1/' + path, {
      method, headers, body: JSON.stringify(body), redirect: 'error', cache: 'no-store',
    });
  }

  function bind(form, action) {
    const button = form.querySelector('button');
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      button.disabled = true;
      try {
        await action();
      } catch {
        status.textContent = 'No se pudo conectar. Puedes intentarlo nuevamente.';
      } finally {
        button.disabled = false;
        busy = false;
      }
    });
  }

  if (['invite', 'recovery'].includes(type) && tokenHash && /^[a-zA-Z0-9_-]{20,256}$/.test(tokenHash)) {
    passwordForm.hidden = false;
    status.textContent = 'Elige una contraseña de al menos ocho caracteres.';
  } else {
    tokenHash = null;
    recovery.hidden = false;
    status.textContent = type ? 'El enlace no es válido. Solicita uno de recuperación.' : 'Solicita un enlace para tu cuenta existente.';
  }

  bind(recovery, async () => {
    const email = document.getElementById('recover-email').value.trim();
    const redirect = encodeURIComponent(location.origin + '/acceso');
    const response = await authRequest('recover?redirect_to=' + redirect, 'POST', { email });
    status.textContent = response.ok
      ? 'Si el correo corresponde a una cuenta habilitada, recibirás un enlace.'
      : 'No se pudo solicitar el enlace. Intenta más tarde o contacta al responsable del diplomado.';
  });

  bind(passwordForm, async () => {
    const password = document.getElementById('new-password').value;
    if (password !== document.getElementById('repeat-password').value) {
      status.textContent = 'Las contraseñas deben coincidir.';
      return;
    }
    if (!accessToken) {
      const verified = await authRequest('verify', 'POST', { token_hash: tokenHash, type });
      if (verified.status === 429 || verified.status >= 500) {
        status.textContent = 'La verificación no está disponible ahora. Intenta nuevamente.';
        return;
      }
      if (!verified.ok) {
        tokenHash = null;
        passwordForm.reset();
        passwordForm.hidden = true;
        recovery.hidden = false;
        status.textContent = 'El enlace venció o ya fue utilizado. Solicita uno de recuperación.';
        return;
      }
      ({ access_token: accessToken } = await verified.json());
      tokenHash = null;
      if (!accessToken) {
        passwordForm.reset();
        passwordForm.hidden = true;
        recovery.hidden = false;
        status.textContent = 'No se pudo verificar el enlace. Solicita uno de recuperación.';
        return;
      }
    }
    const updated = await authRequest('user', 'PUT', { password }, accessToken);
    if (!updated.ok) {
      if (updated.status === 401 || updated.status === 403) {
        accessToken = null;
        passwordForm.reset();
        passwordForm.hidden = true;
        recovery.hidden = false;
        status.textContent = 'La sesión venció. Solicita otro enlace.';
      } else {
        status.textContent = 'No se pudo guardar la contraseña. Prueba con una más fuerte o reintenta en un momento.';
      }
      return;
    }
    accessToken = null;
    passwordForm.reset();
    passwordForm.hidden = true;
    status.textContent = 'Contraseña guardada. Vuelve a VÉRTICE e inicia sesión con tu correo y la nueva contraseña.';
  });
})();
