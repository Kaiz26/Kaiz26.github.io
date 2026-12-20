import { api, ApiError } from '../api';
import { showToast } from '../components/toast';
import { navigate } from '../router';
import { setAuth } from '../state';
import { clearElement, el } from '../utils';

export function renderAuthPage(
  container: HTMLElement,
  initialMode: 'login' | 'register' = 'login',
  onAuthSuccess?: () => Promise<void>
): void {
  clearElement(container);

  let mode: 'login' | 'register' = initialMode;

  const alertBox = el('div', { className: 'form-alert' });
  alertBox.style.display = 'none';

  const setError = (msg: string | null) => {
    if (!msg) {
      alertBox.style.display = 'none';
      alertBox.textContent = '';
    } else {
      alertBox.style.display = 'block';
      alertBox.textContent = msg;
    }
  };

  // --- Login Form Controls ---
  const loginEmailInput = el('input', {
    className: 'form-input',
    attrs: {
      type: 'text',
      placeholder: 'owner@demo.local hoặc owner_minh',
      autocomplete: 'username',
      required: 'true',
    },
  });

  const loginPasswordInput = el('input', {
    className: 'form-input',
    attrs: {
      type: 'password',
      placeholder: 'Nhập mật khẩu',
      autocomplete: 'current-password',
      required: 'true',
    },
  });

  const loginSubmitBtn = el('button', {
    className: 'btn btn-primary',
    text: 'Đăng nhập',
    attrs: { type: 'submit' },
  });

  const loginForm = el(
    'form',
    { className: 'stack-md' },
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Email hoặc Username' }),
      loginEmailInput
    ),
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Mật khẩu' }),
      loginPasswordInput
    ),
    loginSubmitBtn
  );

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setError(null);

    const identifier = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;
    if (!identifier || !password) {
      setError('Vui lòng nhập đầy đủ email/username và mật khẩu');
      return;
    }

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = 'Đang đăng nhập...';

    try {
      const result = await api.login({ identifier, password });
      setAuth(result.token, result.user);
      if (onAuthSuccess) {
        await onAuthSuccess();
      }
      showToast(`Chào mừng ${result.user.full_name}!`, 'success');
      navigate('/groups');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Đăng nhập thất bại';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = 'Đăng nhập';
    }
  });

  // --- Demo Quick-Fill Buttons (không tự đăng nhập) ---
  const fillDemo = (email: string) => {
    mode = 'login';
    renderMode();
    setError(null);
    loginEmailInput.value = email;
    loginPasswordInput.value = 'Demo123!';
    loginEmailInput.focus();
    showToast(`Đã điền tài khoản ${email}. Bấm "Đăng nhập" để tiếp tục.`, 'info');
  };

  const demoBox = el(
    'div',
    { className: 'demo-box' },
    el('div', { className: 'demo-box-title', text: 'Tài khoản Demo (mật khẩu: Demo123!)' }),
    el(
      'div',
      { className: 'demo-btn-grid' },
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'Owner',
        attrs: { type: 'button', title: 'owner@demo.local' },
        on: { click: () => fillDemo('owner@demo.local') },
      }),
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'User cũ',
        attrs: { type: 'button', title: 'olduser@demo.local' },
        on: { click: () => fillDemo('olduser@demo.local') },
      }),
      el('button', {
        className: 'btn btn-secondary btn-sm',
        text: 'User mới',
        attrs: { type: 'button', title: 'newuser@demo.local' },
        on: { click: () => fillDemo('newuser@demo.local') },
      })
    )
  );

  // --- Register Form Controls ---
  const regUsername = el('input', {
    className: 'form-input',
    attrs: { type: 'text', placeholder: 'sinhvien_it3180', required: 'true' },
  });
  const regFullName = el('input', {
    className: 'form-input',
    attrs: { type: 'text', placeholder: 'Nguyễn Văn A', required: 'true' },
  });
  const regEmail = el('input', {
    className: 'form-input',
    attrs: { type: 'email', placeholder: 'sinhvien@demo.local', required: 'true' },
  });
  const regPassword = el('input', {
    className: 'form-input',
    attrs: { type: 'password', placeholder: 'Tối thiểu 6 ký tự', required: 'true' },
  });
  const regSubmitBtn = el('button', {
    className: 'btn btn-primary',
    text: 'Tạo tài khoản',
    attrs: { type: 'submit' },
  });

  const registerForm = el(
    'form',
    { className: 'stack-md' },
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Tên đăng nhập (username)' }),
      regUsername
    ),
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Họ và tên' }),
      regFullName
    ),
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Email' }),
      regEmail
    ),
    el(
      'div',
      { className: 'form-group' },
      el('label', { className: 'form-label', text: 'Mật khẩu' }),
      regPassword
    ),
    regSubmitBtn
  );

  registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    setError(null);

    const username = regUsername.value.trim();
    const full_name = regFullName.value.trim();
    const email = regEmail.value.trim();
    const password = regPassword.value;

    if (username.length < 3) {
      setError('Username phải có ít nhất 3 ký tự');
      return;
    }
    if (!full_name) {
      setError('Vui lòng nhập họ và tên');
      return;
    }
    if (!email.includes('@')) {
      setError('Email không hợp lệ');
      return;
    }
    if (password.length < 6) {
      setError('Mật khẩu phải có ít nhất 6 ký tự');
      return;
    }

    regSubmitBtn.disabled = true;
    regSubmitBtn.textContent = 'Đang đăng ký...';

    try {
      const result = await api.register({ username, email, password, full_name });
      setAuth(result.token, result.user);
      if (onAuthSuccess) {
        await onAuthSuccess();
      }
      showToast('Đăng ký tài khoản thành công!', 'success');
      navigate('/groups');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Đăng ký thất bại';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      regSubmitBtn.disabled = false;
      regSubmitBtn.textContent = 'Tạo tài khoản';
    }
  });

  // --- Mode Switch Tabs ---
  const loginTab = el('button', {
    className: 'tab-btn',
    text: 'Đăng nhập',
    attrs: { type: 'button' },
    on: {
      click: () => {
        mode = 'login';
        setError(null);
        renderMode();
      },
    },
  });

  const registerTab = el('button', {
    className: 'tab-btn',
    text: 'Đăng ký',
    attrs: { type: 'button' },
    on: {
      click: () => {
        mode = 'register';
        setError(null);
        renderMode();
      },
    },
  });

  const formHost = el('div', { className: 'stack-md' });

  const renderMode = () => {
    loginTab.classList.toggle('active', mode === 'login');
    registerTab.classList.toggle('active', mode === 'register');
    clearElement(formHost);
    formHost.appendChild(alertBox);
    if (mode === 'login') {
      formHost.appendChild(loginForm);
      formHost.appendChild(demoBox);
    } else {
      formHost.appendChild(registerForm);
    }
  };

  renderMode();

  const card = el(
    'div',
    { className: 'auth-card' },
    el(
      'div',
      { className: 'auth-header' },
      el('span', { className: 'brand-mark', text: 'CN' }),
      el('h1', { text: 'Quản Lý Cộng Đồng IT3180' }),
      el('p', { text: 'Nền tảng quản lý cộng đồng, kiểm duyệt nội dung và phân quyền RBAC' })
    ),
    el('div', { className: 'tabs' }, loginTab, registerTab),
    formHost
  );

  container.appendChild(el('div', { className: 'auth-page' }, card));
}
