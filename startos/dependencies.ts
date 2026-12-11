import { prowlarrDescription, qbittorrentDescription } from './manifest/i18n'
import { sdk } from './sdk'

export const dependencies = sdk.Dependencies.of()
  .addDependency(
    sdk.Dependency.required('qbittorrent', {
      description: qbittorrentDescription,
      metadata: {
        title: 'qBittorrent',
        icon: 'https://raw.githubusercontent.com/Start9Labs/qbittorrent-startos/144467638ad057ca958661484b0e2f86f24e0ee3/icon.svg',
      },
      versionRange: '>=5.3.1:1',
      kind: 'running',
      healthChecks: ['primary'],
    }),
  )
  .addDependency(
    sdk.Dependency.required('prowlarr', {
      description: prowlarrDescription,
      metadata: {
        title: 'Prowlarr',
        icon: 'https://raw.githubusercontent.com/Start9Labs/prowlarr-startos/fe368cd1843c6b7e2b47ef0829341a9d9d45a596/icon.svg',
      },
      versionRange: '>=3.0.2.5780:1',
      kind: 'running',
      healthChecks: ['primary'],
    }),
  )
