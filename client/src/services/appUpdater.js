import { isLocalRuntime } from './localRepoSync.js';

const UPDATER_BASE = '/__vellum_updater';
const SECURITY_HEADER = { 'X-Requested-With': 'Vellum-MD' };

export function getAppVersion() {
  try {
    // eslint-disable-next-line no-undef
    return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

function getCurrentBundleScriptPath() {
  if (typeof document === 'undefined') return '';
  const scripts = Array.from(document.querySelectorAll('script[type="module"][src]'));
  const bundle = scripts.find((s) => /\/assets\/index-[^/]+\.js/.test(s.getAttribute('src') || ''));
  return bundle ? bundle.getAttribute('src') || '' : '';
}

async function checkStaticWebUpdate() {
  const version = getAppVersion();
  const currentAsset = getCurrentBundleScriptPath();
  if (!currentAsset) {
    return {
      mode: 'web-static',
      version,
      updateAvailable: false,
      checkedAt: new Date().toISOString(),
      message: 'Running latest version in browser.'
    };
  }

  const res = await fetch(`/index.html?t=${Date.now()}`, {
    cache: 'no-store',
    credentials: 'same-origin'
  });
  if (!res.ok) {
    throw new Error(`Could not check for web updates (HTTP ${res.status}).`);
  }
  const html = await res.text();
  const match = /src="(\/assets\/index-[^"]+\.js)"/.exec(html);
  const latestAsset = match ? match[1] : '';
  const updateAvailable = Boolean(latestAsset && latestAsset !== currentAsset);

  return {
    mode: 'web-static',
    version,
    updateAvailable,
    currentAsset,
    latestAsset,
    checkedAt: new Date().toISOString(),
    message: updateAvailable
      ? 'A newer deployed version of Vellum MD is live. Reload to switch to the latest build.'
      : 'You are running the latest deployed version.'
  };
}

export async function checkAppUpdate() {
  if (isLocalRuntime()) {
    try {
      const res = await fetch(`${UPDATER_BASE}/check`, {
        method: 'GET',
        headers: SECURITY_HEADER,
        credentials: 'same-origin',
        cache: 'no-store'
      });
      if (res.ok) {
        const data = await res.json();
        return {
          ...data,
          checkedAt: new Date().toISOString()
        };
      }
    } catch {
      // Dev bridge not active (e.g. `vite preview`); fall back to static bundle check
    }
  }

  return checkStaticWebUpdate();
}

export async function applyLocalGitUpdate() {
  const res = await fetch(`${UPDATER_BASE}/apply`, {
    method: 'POST',
    headers: SECURITY_HEADER,
    credentials: 'same-origin'
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Failed to update source code (HTTP ${res.status}).`);
  }
  return data;
}
