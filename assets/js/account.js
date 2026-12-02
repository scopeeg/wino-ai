(() => {
  'use strict';
  const { api } = window.Wimo;
  const { t } = window.WimoI18n;
  const $ = id => document.getElementById(id);
  const form = $('auth-form');
  const password = form.elements.password;
  let login;
  function render() {
    login = location.hash === '#login';
    $('auth-title').textContent = t(login ? 'auth.titleLogin' : 'auth.titleRegister');
    $('auth-description').textContent = t(login ? 'auth.descLogin' : 'auth.descRegister');
    $('auth-submit').textContent = t(login ? 'auth.submitLogin' : 'auth.submitRegister');
    $('auth-switch-text').textContent = t(login ? 'auth.switchToRegister' : 'auth.switchToLogin');
    $('auth-switch').textContent = t(login ? 'auth.registerAction' : 'auth.loginAction');
    $('auth-switch').href = login ? '#register' : '#login';
    $('registration-fields').hidden = login;
    ['name', 'sector'].forEach(name => { form.elements[name].disabled = login; });
    password.autocomplete = login ? 'current-password' : 'new-password';
    password.minLength = login ? 1 : 10;
    $('password-hint').hidden = login;
    $('auth-error').hidden = true;
  }
  addEventListener('hashchange', render);
  render();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    $('auth-error').hidden = true;
    try {
      await api(login ? '/api/login' : '/api/register', 'POST', Object.fromEntries(new FormData(form)));
      location.replace('/dashboard');
    } catch (error) {
      $('auth-error').textContent = error.message;
      $('auth-error').hidden = false;
    } finally { button.disabled = false; }
  });
})();
