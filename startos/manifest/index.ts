import { setupManifest } from '@start9labs/start-sdk'
import { long, short } from './i18n'

const dockerImage = 'crossseed/cross-seed'
const dockerVersion =
  '6.13.9@sha256:c310f84e040b82c140424f6377fa36487335261037175ef9cec3aefc92b93076'

export const manifest = setupManifest({
  id: 'cross-seed',
  title: 'cross-seed',
  license: 'Apache-2.0',
  packageRepo: 'https://github.com/Start9Labs/cross-seed-startos',
  upstreamRepo: 'https://github.com/cross-seed/cross-seed',
  marketingUrl: 'https://www.cross-seed.org/',
  donationUrl: null,
  description: { short, long },
  volumes: ['main'],
  sharedVolumes: true,
  images: {
    'cross-seed': {
      source: { dockerTag: `${dockerImage}:${dockerVersion}` },
      arch: ['x86_64', 'aarch64'],
    },
  },
})
