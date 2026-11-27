export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl: string;
  releaseNotes?: string;
}

const GITHUB_OWNER = 'Fabricio-Cocconi';
const GITHUB_REPO = 'korda-music-player';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
const RELEASES_PAGE = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

export function parseSemverParts(v: string): [number, number, number] {
  const clean = v.trim().replace(/^v/i, '').split(/[-+]/)[0] ?? '';
  const nums = clean.split('.').map((p) => Number.parseInt(p, 10));
  return [
    Number.isFinite(nums[0]) ? nums[0] : 0,
    Number.isFinite(nums[1]) ? nums[1] : 0,
    Number.isFinite(nums[2]) ? nums[2] : 0,
  ];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemverParts(latest);
  const b = parseSemverParts(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

export async function checkForUpdates(
  currentVersion: string,
  opts?: { platform?: 'windows' | 'android'; httpFetch?: typeof fetch },
): Promise<UpdateCheckResult> {
  const doFetch = opts?.httpFetch ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await doFetch(LATEST_RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Korda-Music-Player-Updater',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: currentVersion,
        releaseUrl: RELEASES_PAGE,
        downloadUrl: RELEASES_PAGE,
      };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string }>;
    };

    const latestVersion = (data.tag_name ?? currentVersion).replace(/^v/i, '').trim() || currentVersion;
    const releaseUrl = data.html_url || RELEASES_PAGE;
    const assetRe = opts?.platform === 'android' ? /\.apk$/i : /\.(exe|msi|zip)$/i;
    const installerAsset = data.assets?.find((a) => assetRe.test(a.name ?? ''));
    const downloadUrl = installerAsset?.browser_download_url || releaseUrl;

    return {
      hasUpdate: isNewerVersion(latestVersion, currentVersion),
      currentVersion,
      latestVersion,
      releaseUrl,
      downloadUrl,
      releaseNotes: data.body?.slice(0, 320),
    };
  } catch {
    return {
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: RELEASES_PAGE,
      downloadUrl: RELEASES_PAGE,
    };
  } finally {
    clearTimeout(timer);
  }
}
