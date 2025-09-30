const loginForm = document.getElementById('login-form');
const loginButton = loginForm.querySelector('button[type="submit"]');
const statusElement = loginForm.querySelector('.status');
const sessionCard = document.getElementById('session-card');
const sessionRole = document.getElementById('session-role');
const sessionTitle = document.getElementById('session-title');
const sessionDescription = document.getElementById('session-description');
const sessionMenu = document.getElementById('session-menu');
const sessionToken = document.getElementById('session-token');
const roleOverlay = document.getElementById('role-overlay');
const roleOptions = document.getElementById('role-options');

const endpoints = {
    login: '/api/auth/login',
    loginWithRole: '/api/auth/login-with-role',
    userMenus: '/api/menus/user-access'
};

let pendingRoleSelection = null;
let activeSession = null;

loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const formData = new FormData(loginForm);
    const username = (formData.get('username') || '').trim();
    const password = formData.get('password') || '';

    if (!username || !password) {
        setStatus('Username dan password wajib diisi.', true);
        return;
    }

    resetSessionView();
    setStatus('Memproses login...', false);
    setLoading(true);

    try {
        const response = await fetch(endpoints.login, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });

        const payload = await parseJSON(response);

        if (!response.ok || !payload.success) {
            throw new Error(payload.message || 'Login gagal.');
        }

        if (payload.data?.requiresRoleSelection) {
            pendingRoleSelection = {
                username,
                password,
                roles: payload.data.roles || [],
                user: payload.data.user
            };
            openRoleOverlay(pendingRoleSelection.roles);
            setStatus('Pilih role yang ingin digunakan.', false);
            return;
        }

        handleAuthenticated(payload.data, 'Login berhasil.');
    } catch (error) {
        setStatus(error.message || 'Terjadi kesalahan saat login.', true);
    } finally {
        setLoading(false);
    }
});

function handleAuthenticated(data, message) {
    if (!data?.accessToken || !data.user) {
        setStatus('Data token tidak ditemukan pada respons.', true);
        return;
    }

    activeSession = {
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
        user: data.user
    };

    renderSession(data.user, data.accessToken);
    setStatus(message, false);
}

function renderSession(user, accessToken) {
    const roleLabel = user.role || 'Tidak diketahui';
    sessionRole.textContent = `${user.fullName || user.username} — ${roleLabel}`;
    sessionTitle.textContent = `Dashboard ${roleLabel}`;
    sessionDescription.textContent = `Anda sedang login sebagai ${roleLabel}.`; 
    sessionToken.textContent = accessToken;

    sessionMenu.innerHTML = '';
    sessionCard.hidden = false;

    fetchMenus(accessToken);
}

async function fetchMenus(token) {
    try {
        const response = await fetch(endpoints.userMenus, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        const payload = await parseJSON(response);

        if (!response.ok || !payload.success) {
            throw new Error(payload.message || 'Gagal memuat menu.');
        }

        const menus = Array.isArray(payload.data) ? payload.data : [];

        if (menus.length === 0) {
            const item = document.createElement('li');
            item.textContent = 'Tidak ada menu yang dapat diakses.';
            sessionMenu.appendChild(item);
            return;
        }

        renderMenuTree(menus);
    } catch (error) {
        const item = document.createElement('li');
        item.textContent = error.message || 'Menu tidak dapat dimuat.';
        sessionMenu.appendChild(item);
    }
}

function renderMenuTree(nodes, depth = 0) {
    nodes.forEach((node) => {
        const item = document.createElement('li');
        const prefix = depth > 0 ? '— '.repeat(depth) : '';
        item.textContent = `${prefix}${node.name}`;
        sessionMenu.appendChild(item);

        if (Array.isArray(node.children) && node.children.length > 0) {
            renderMenuTree(node.children, depth + 1);
        }
    });
}

function openRoleOverlay(roles) {
    roleOptions.innerHTML = '';

    if (!Array.isArray(roles) || roles.length === 0) {
        closeRoleOverlay();
        setStatus('Role tidak ditemukan untuk user ini.', true);
        return;
    }

    roles.forEach((role) => {
        const option = document.createElement('div');
        option.className = 'role-option';

        const info = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = role.name;
        const note = document.createElement('span');
        note.textContent = `Gunakan role ${role.name} untuk sesi ini.`;
        info.append(title, note);

        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Pilih';
        button.addEventListener('click', () => selectRole(role));

        option.append(info, button);
        roleOptions.append(option);
    });

    roleOverlay.classList.add('active');
    roleOverlay.setAttribute('aria-hidden', 'false');
    roleOverlay.focus({ preventScroll: true });
}

function closeRoleOverlay() {
    roleOverlay.classList.remove('active');
    roleOverlay.setAttribute('aria-hidden', 'true');
    roleOptions.innerHTML = '';
}

async function selectRole(role) {
    if (!pendingRoleSelection) {
        closeRoleOverlay();
        return;
    }

    setStatus(`Memproses role ${role.name}...`, false);
    disableRoleButtons(true);

    try {
        const response = await fetch(endpoints.loginWithRole, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                username: pendingRoleSelection.username,
                password: pendingRoleSelection.password,
                selectedRoleId: role.id
            })
        });

        const payload = await parseJSON(response);

        if (!response.ok || !payload.success) {
            throw new Error(payload.message || 'Gagal memilih role.');
        }

        handleAuthenticated(payload.data, `Role ${role.name} dipilih.`);
        closeRoleOverlay();
        pendingRoleSelection = null;
    } catch (error) {
        setStatus(error.message || 'Role tidak dapat dipilih.', true);
        disableRoleButtons(false);
    }
}

function disableRoleButtons(state) {
    roleOptions.querySelectorAll('button').forEach((button) => {
        button.disabled = state;
    });
}

roleOverlay.addEventListener('click', (event) => {
    if (event.target === roleOverlay) {
        closeRoleOverlay();
        pendingRoleSelection = null;
        setStatus('Pemilihan role dibatalkan.', true);
    }
});

document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && roleOverlay.classList.contains('active')) {
        closeRoleOverlay();
        pendingRoleSelection = null;
        setStatus('Pemilihan role ditutup.', true);
    }
});

function setLoading(state) {
    loginButton.disabled = state;
    loginButton.textContent = state ? 'Memproses...' : 'Masuk';
}

function resetSessionView() {
    activeSession = null;
    sessionCard.hidden = true;
    sessionMenu.innerHTML = '';
    sessionToken.textContent = '';
}

function setStatus(message, isError) {
    statusElement.textContent = message;
    statusElement.classList.toggle('error', isError);
    statusElement.classList.toggle('success', !isError);
}

async function parseJSON(response) {
    try {
        return await response.json();
    } catch (error) {
        return {};
    }
}
