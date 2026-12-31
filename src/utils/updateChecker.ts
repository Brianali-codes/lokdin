// src/utils/updateChecker.ts
import Constants from 'expo-constants';
import { Linking } from 'react-native';

const GITHUB_REPO = 'Brianali-codes/lokdin';

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseName: string;
  releaseNotes: string;
  downloadUrl: string;
  publishedAt?: string;
}

export function getCurrentAppVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const cleanB = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(cleanA.length, cleanB.length);
  for (let i = 0; i < len; i++) {
    const numA = cleanA[i] ?? 0;
    const numB = cleanB[i] ?? 0;
    if (numA !== numB) return numA > numB ? 1 : -1;
  }
  return 0;
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  const currentVersion = getCurrentAppVersion();
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseName: `Lokdin v${currentVersion}`,
        releaseNotes: 'You are running the latest available build.',
        downloadUrl: `https://github.com/${GITHUB_REPO}/releases`,
      };
    }

    const data = await res.json();
    const rawTag = String(data.tag_name || data.name || currentVersion);
    const latestVersion = rawTag.replace(/^v/i, '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apkAsset = assets.find((a: { name?: string }) =>
      String(a?.name || '').toLowerCase().endsWith('.apk')
    );

    const downloadUrl =
      apkAsset?.browser_download_url ||
      data.html_url ||
      `https://github.com/${GITHUB_REPO}/releases/latest`;

    return {
      currentVersion,
      latestVersion,
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
      releaseName: String(data.name || `Lokdin v${latestVersion}`),
      releaseNotes: String(data.body || 'Bug fixes, audio engine upgrades, and UI polish.'),
      downloadUrl,
      publishedAt: data.published_at,
    };
  } catch {
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseName: `Lokdin v${currentVersion}`,
      releaseNotes: 'Offline — unable to reach GitHub Releases.',
      downloadUrl: `https://github.com/${GITHUB_REPO}/releases`,
    };
  }
}

export function openUpdateDownload(url: string) {
  Linking.openURL(url).catch(() => {});
}